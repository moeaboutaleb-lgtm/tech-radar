import { createHash } from "node:crypto";
import { searchBraveSlice, type BraveEndpoint } from "./brave";
import { sql } from "./db";
import { searchGdelt } from "./gdelt";
import { embedInChunks } from "./ingestion";
import {
  BRAVE_CONCURRENCY,
  MAX_PAGES_PER_QUERY,
  SWEEP_TIME_BUDGET_MS,
  YOUTUBE_DAILY_SEARCHES,
} from "./search-config";
import { type FetchLike, type SearchHit, SearchProviderError, type TimeWindow } from "./search";
import { SEARCH_SOURCES } from "./sources";
import {
  type BraveChannel,
  type Channel,
  allChannels,
  braveChannels,
  braveSlices,
  coverageStart,
  isDue,
  requireSearchKeys,
  screenHits,
  searchDay,
  searchedToday,
} from "./sweep";
import { vendorSignal } from "./vendor";
import { WINDOW_DAYS } from "./window";
import { YoutubeQuotaError, searchYoutubePage } from "./youtube";

const BRAVE_ENDPOINT: Record<BraveChannel, BraveEndpoint> = {
  "brave-web": "web",
  "brave-news": "news",
  "brave-video": "videos",
  "brave-linkedin": "web",
};

/**
 * "due": opening the hub searches what has not been searched for a day.
 * "not-today": manual Refresh searches what has not been searched today.
 */
export type SweepMode = "due" | "not-today";

export type SweepReport = {
  note: string;
  /** Searches the time budget left for the next refresh. */
  pending: boolean;
};

type Stats = {
  found: number;
  kept: number;
  undated: number;
  xDropped: number;
  changelogDropped: number;
  braveQueries: number;
  bravePages: number;
  braveDays: number;
  youtubePages: number;
  gdeltQueries: number;
  errors: Set<string>;
  youtubeCutShort: Set<string>;
  unfinished: Set<string>;
};

/**
 * Search each feed tag on every channel the mode selects and save what it
 * finds into the 30-day store. Throws SearchKeyError before any call when a
 * search key is missing. Each finished search moves its channel's coverage
 * forward, so a sweep cut short by the time budget resumes where it stopped.
 */
export async function sweepTags(
  tags: string[],
  options: {
    mode: SweepMode;
    now?: Date;
    budgetMs?: number;
    fetchImpl?: FetchLike;
    gdeltSpacingMs?: number;
  },
): Promise<SweepReport> {
  const unique = [...new Set(tags)];
  if (unique.length === 0) return { note: "No feed tags to search.", pending: false };
  requireSearchKeys();
  const now = options.now ?? new Date();
  const deadline = Date.now() + (options.budgetMs ?? SWEEP_TIME_BUDGET_MS);
  const coverage = await loadCoverage(unique);
  const selected = new Map<string, Channel[]>();
  for (const tag of unique) {
    const channels = allChannels().filter((channel) => {
      const covered = coverage.get(coverKey(tag, channel)) ?? null;
      return options.mode === "due" ? isDue(covered, now) : !searchedToday(covered, now);
    });
    if (channels.length > 0) selected.set(tag, channels);
  }
  if (selected.size === 0) {
    return {
      note:
        options.mode === "due"
          ? `All ${unique.length} tags were searched in the last day.`
          : `All ${unique.length} tags were already searched today, so they were only re-scored.`,
      pending: false,
    };
  }

  const stats: Stats = {
    found: 0,
    kept: 0,
    undated: 0,
    xDropped: 0,
    changelogDropped: 0,
    braveQueries: 0,
    bravePages: 0,
    braveDays: 0,
    youtubePages: 0,
    gdeltQueries: 0,
    errors: new Set(),
    youtubeCutShort: new Set(),
    unfinished: new Set(),
  };
  const ctx = { now, deadline, coverage, stats, fetchImpl: options.fetchImpl };
  const wants = (channel: Channel) =>
    [...selected].filter(([, channels]) => channels.includes(channel)).map(([tag]) => tag);

  await Promise.all([
    sweepBrave(ctx, braveChannels().flatMap((channel) => wants(channel).map((tag) => ({ tag, channel })))),
    sweepYoutube(ctx, wants("youtube")),
    sweepGdelt(ctx, wants("gdelt"), options.gdeltSpacingMs),
  ]);
  await embedMissing();
  return {
    note: sweepNote(stats, selected.size, unique.length, options.mode),
    pending: stats.unfinished.size > 0,
  };
}

type Ctx = {
  now: Date;
  deadline: number;
  coverage: Map<string, Date>;
  stats: Stats;
  fetchImpl?: FetchLike;
};

function coverKey(tag: string, channel: Channel): string {
  return `${tag}\u0000${channel}`;
}

async function loadCoverage(tags: string[]): Promise<Map<string, Date>> {
  const rows = await sql<{ tag: string; channel: string; covered_through: string }>(
    `select tag, channel, covered_through::text as covered_through
     from tag_sweeps where tag = any($1::text[])`,
    [tags],
  );
  return new Map(
    rows.map((row) => [coverKey(row.tag, row.channel as Channel), new Date(row.covered_through)]),
  );
}

async function setCoverage(ctx: Ctx, tag: string, channel: Channel, through: Date): Promise<void> {
  await sql(
    `insert into tag_sweeps (tag, channel, covered_through) values ($1, $2, $3::timestamptz)
     on conflict (tag, channel) do update set covered_through = excluded.covered_through`,
    [tag, channel, through.toISOString()],
  );
  ctx.coverage.set(coverKey(tag, channel), through);
}

/** A search service's failure goes in the refresh note; anything else (a database error) fails the refresh. */
function errorText(error: unknown): string {
  if (error instanceof SearchProviderError) return error.message;
  throw error;
}

async function keep(ctx: Ctx, tag: string, hits: SearchHit[]): Promise<void> {
  const screened = screenHits(hits, ctx.now);
  ctx.stats.found += hits.length;
  ctx.stats.kept += screened.kept.length;
  ctx.stats.undated += screened.undated;
  ctx.stats.xDropped += screened.xDropped;
  ctx.stats.changelogDropped += screened.changelogDropped;
  for (const hit of screened.kept) {
    const id = await saveHit(hit);
    await sql(`insert into item_tags (item_id, tag) values ($1, $2) on conflict do nothing`, [
      id,
      tag,
    ]);
  }
}

/** Brave: each tag and channel walks its uncovered days oldest first, one query per day. */
async function sweepBrave(
  ctx: Ctx,
  jobs: Array<{ tag: string; channel: BraveChannel }>,
): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const { tag, channel } = jobs[next++]!;
      const covered = ctx.coverage.get(coverKey(tag, channel)) ?? null;
      for (const slice of braveSlices(covered, ctx.now)) {
        if (Date.now() > ctx.deadline) {
          ctx.stats.unfinished.add(tag);
          break;
        }
        try {
          const result = await searchBraveSlice({
            endpoint: BRAVE_ENDPOINT[channel],
            provider: channel,
            query: channel === "brave-linkedin" ? `${tag} site:linkedin.com/posts` : tag,
            freshness: slice.freshness,
            window: slice.window,
            maxPages: MAX_PAGES_PER_QUERY,
            fetchImpl: ctx.fetchImpl,
          });
          ctx.stats.braveQueries += 1;
          ctx.stats.bravePages += result.pages;
          if (slice.freshness !== "pd") ctx.stats.braveDays += 1;
          await keep(ctx, tag, result.hits);
          await setCoverage(ctx, tag, channel, slice.window.end);
        } catch (error) {
          ctx.stats.errors.add(errorText(error));
          break;
        }
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(BRAVE_CONCURRENCY, jobs.length) }, worker));
}

async function takeYoutubeSearch(day: string): Promise<boolean> {
  const rows = await sql<{ searches: number }>(
    `insert into youtube_quota (day, searches) values ($1, 1)
     on conflict (day) do update set searches = youtube_quota.searches + 1
     where youtube_quota.searches < $2
     returning searches`,
    [day, YOUTUBE_DAILY_SEARCHES],
  );
  return rows.length > 0 && Number(rows[0]!.searches) <= YOUTUBE_DAILY_SEARCHES;
}

/**
 * YouTube spends the daily search quota a page at a time across tags: every
 * tag's first page, then a second page for each tag whose first came back
 * full, and so on. A tag the quota stops early is named in the refresh note.
 */
async function sweepYoutube(ctx: Ctx, tags: string[]): Promise<void> {
  const day = searchDay(ctx.now);
  const states = tags
    .map((tag) => {
      const covered = ctx.coverage.get(coverKey(tag, "youtube")) ?? null;
      const window: TimeWindow = { start: coverageStart(covered, ctx.now), end: ctx.now };
      return { tag, covered, window, pageToken: null as string | null, pages: 0 };
    })
    .sort((a, b) => (a.covered?.getTime() ?? 0) - (b.covered?.getTime() ?? 0));
  let active = states;
  let stopped: "quota" | "time" | null = null;
  while (active.length > 0 && !stopped) {
    const still: typeof active = [];
    for (const state of active) {
      if (stopped) {
        still.push(state);
        continue;
      }
      if (Date.now() > ctx.deadline) {
        stopped = "time";
        still.push(state);
        continue;
      }
      if (!(await takeYoutubeSearch(day))) {
        stopped = "quota";
        still.push(state);
        continue;
      }
      try {
        const page = await searchYoutubePage({
          query: state.tag,
          window: state.window,
          pageToken: state.pageToken,
          fetchImpl: ctx.fetchImpl,
        });
        state.pages += 1;
        ctx.stats.youtubePages += 1;
        await keep(ctx, state.tag, page.hits);
        if (page.nextPageToken && state.pages < MAX_PAGES_PER_QUERY) {
          state.pageToken = page.nextPageToken;
          still.push(state);
        } else {
          await setCoverage(ctx, state.tag, "youtube", state.window.end);
        }
      } catch (error) {
        if (error instanceof YoutubeQuotaError) {
          await sql(`update youtube_quota set searches = $2 where day = $1`, [
            day,
            YOUTUBE_DAILY_SEARCHES,
          ]);
          stopped = "quota";
          still.push(state);
          continue;
        }
        ctx.stats.errors.add(errorText(error));
      }
    }
    active = still;
  }
  for (const state of active) {
    if (stopped === "time") {
      ctx.stats.unfinished.add(state.tag);
      continue;
    }
    ctx.stats.youtubeCutShort.add(state.tag);
    if (state.pages > 0) await setCoverage(ctx, state.tag, "youtube", state.window.end);
  }
}

/** GDELT: one query per tag over what it has not covered: the last day, or 30 days for a new tag. */
async function sweepGdelt(ctx: Ctx, tags: string[], spacingMs?: number): Promise<void> {
  for (const tag of tags) {
    if (Date.now() > ctx.deadline) {
      ctx.stats.unfinished.add(tag);
      continue;
    }
    const covered = ctx.coverage.get(coverKey(tag, "gdelt")) ?? null;
    const window: TimeWindow = { start: coverageStart(covered, ctx.now), end: ctx.now };
    try {
      const hits = await searchGdelt({ tag, window, fetchImpl: ctx.fetchImpl, spacingMs });
      ctx.stats.gdeltQueries += 1;
      await keep(ctx, tag, hits);
      await setCoverage(ctx, tag, "gdelt", window.end);
    } catch (error) {
      ctx.stats.errors.add(errorText(error));
    }
  }
}

async function saveHit(hit: SearchHit & { published_at: string }): Promise<string> {
  const vendor = vendorSignal(hit.url);
  const contentHash = createHash("sha256")
    .update(`${hit.url}|${hit.title}`)
    .digest("hex")
    .slice(0, 24);
  const rows = await sql<{ id: string }>(
    `insert into items (
       id, source_id, url, title, summary, image_url, published_at,
       engagement_score, is_vendor, vendor_penalty, content_hash, embedding,
       publisher, kind
     ) values ($1,$2,$3,$4,$5,$6,$7::timestamptz,null,$8,$9,$10,null,$11,$12)
     on conflict (url) do update set
       title = excluded.title,
       summary = case when excluded.summary = '' then items.summary else excluded.summary end,
       image_url = coalesce(excluded.image_url, items.image_url),
       published_at = excluded.published_at,
       is_vendor = excluded.is_vendor,
       vendor_penalty = excluded.vendor_penalty,
       content_hash = excluded.content_hash,
       publisher = excluded.publisher,
       kind = excluded.kind,
       embedding = case
         when items.title = excluded.title
           and (excluded.summary = '' or items.summary = excluded.summary)
         then items.embedding
         else null
       end
     returning id`,
    [
      `item-${contentHash}`,
      SEARCH_SOURCES[hit.provider].id,
      hit.url,
      hit.title,
      hit.summary,
      hit.image_url,
      hit.published_at,
      vendor.isVendor,
      vendor.penalty,
      contentHash,
      hit.publisher,
      hit.kind,
    ],
  );
  return rows[0]!.id;
}

async function embedMissing(): Promise<void> {
  const cutoff = new Date(Date.now() - WINDOW_DAYS * 86_400_000).toISOString();
  const rows = await sql<{ id: string; title: string; summary: string }>(
    `select id, title, summary from items
     where embedding is null and published_at >= $1::timestamptz`,
    [cutoff],
  );
  if (rows.length === 0) return;
  const vectors = await embedInChunks(rows.map((row) => `${row.title}\n${row.summary}`));
  for (let index = 0; index < rows.length; index += 1) {
    const vector = vectors[index];
    if (!vector) continue;
    await sql(`update items set embedding = $2::jsonb where id = $1`, [
      rows[index]!.id,
      JSON.stringify(vector),
    ]);
  }
}

function sweepNote(stats: Stats, searched: number, total: number, mode: SweepMode): string {
  const skipped = total - searched;
  const parts = [
    `Searched ${searched} of ${total} tags${
      skipped > 0
        ? ` (${skipped} ${mode === "due" ? "searched in the last day" : "already searched today"}, only re-scored)`
        : ""
    }: ${stats.found} results, ${stats.kept} posts in the 30-day window.`,
    `Brave ran ${stats.braveQueries} queries (${stats.bravePages} pages${
      stats.braveDays > 0 ? `, ${stats.braveDays} of them for earlier days` : ""
    }), YouTube ${stats.youtubePages} pages, GDELT ${stats.gdeltQueries} queries.`,
  ];
  if (stats.undated > 0) parts.push(`${stats.undated} without a date were left out.`);
  if (stats.xDropped > 0) parts.push(`${stats.xDropped} X/Twitter links were left out.`);
  if (stats.changelogDropped > 0) {
    parts.push(`${stats.changelogDropped} vendor changelog pages were left out.`);
  }
  if (stats.youtubeCutShort.size > 0) {
    parts.push(
      `YouTube's daily search quota cut short: ${[...stats.youtubeCutShort].join(", ")}.`,
    );
  }
  if (stats.errors.size > 0) {
    parts.push(`${[...stats.errors].join(" ")} Those searches run again on the next refresh.`);
  }
  if (stats.unfinished.size > 0) {
    parts.push(
      `The time limit stopped searches for ${[...stats.unfinished].join(", ")}; they continue on the next refresh.`,
    );
  }
  return parts.join(" ");
}
