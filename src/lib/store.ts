import { createHash, randomUUID } from "node:crypto";
import { sql } from "./db";
import { embedTexts } from "./embeddings";
import { fetchLiveArticles, matchAndRank } from "./ingestion";
import { createSqlPurposeCache } from "./purpose-db";
import { gateCandidates, type GateDocument } from "./purpose-gate";
import {
  PURPOSE_CUTOFF,
  PurposeGateError,
  hostFromUrl,
  isPurposeBypassHost,
} from "./purpose";
import { RERANK_CALLS_PER_REQUEST, rerankWithVoyage, voyageConfigured } from "./rerank";
import { buildSampleItems } from "./sample-data";
import { CURATED_SOURCES } from "./sources";
import { normalizeTags } from "./tags";
import type { ArticleItem, FeedItem, RefreshInfo, Thread } from "./types";

const SEED_THREAD_NAME = "AI & Context";
const SEED_TAGS = ["ai", "llm", "semantic layer", "context engineering"];
const TOP_CAP = 40;
const STALE_MS = 15 * 60 * 1000;
const RETENTION_DAYS = 30;

let refreshInFlight: Promise<RefreshInfo> | null = null;
let purposeFollowUp: ReturnType<typeof setTimeout> | null = null;

function schedulePurposeFollowUp(): void {
  if (purposeFollowUp) return;
  purposeFollowUp = setTimeout(() => {
    purposeFollowUp = null;
    void refreshAll(true).catch(() => {});
  }, 1_000);
}

export async function ensureSources(): Promise<void> {
  for (const source of CURATED_SOURCES) {
    await sql(
      `insert into sources (id, name, feed_url, kind, authority_score, active)
       values ($1, $2, $3, $4, $5, true)
       on conflict (id) do update set
         name = excluded.name,
         feed_url = excluded.feed_url,
         kind = excluded.kind,
         authority_score = excluded.authority_score,
         active = true`,
      [
        source.id,
        source.name,
        source.feed_url,
        source.kind,
        source.authority_score,
      ],
    );
  }
}

export async function ensureSeedThread(ownerSub: string): Promise<Thread> {
  const existing = await sql<{
    id: string;
    owner_sub: string;
    name: string;
    created_at: string;
  }>(
    `select id, owner_sub, name, created_at::text as created_at
     from threads
     where owner_sub = $1 and name = $2
     limit 1`,
    [ownerSub, SEED_THREAD_NAME],
  );

  if (existing[0]) {
    const tags = await sql<{ tag: string }>(
      `select tag from thread_tags where thread_id = $1 order by tag`,
      [existing[0].id],
    );
    return { ...existing[0], tags: tags.map((t) => t.tag) };
  }

  const id = `thr-${createHash("sha256").update(`${ownerSub}:${SEED_THREAD_NAME}`).digest("hex").slice(0, 16)}`;
  await sql(
    `insert into threads (id, owner_sub, name) values ($1, $2, $3)
     on conflict (id) do nothing`,
    [id, ownerSub, SEED_THREAD_NAME],
  );
  for (const tag of SEED_TAGS) {
    await sql(
      `insert into thread_tags (thread_id, tag) values ($1, $2)
       on conflict do nothing`,
      [id, tag],
    );
  }
  return {
    id,
    owner_sub: ownerSub,
    name: SEED_THREAD_NAME,
    created_at: new Date().toISOString(),
    tags: [...SEED_TAGS],
  };
}

export async function listThreads(ownerSub: string): Promise<Thread[]> {
  await ensureSeedThread(ownerSub);
  const rows = await sql<{
    id: string;
    owner_sub: string;
    name: string;
    created_at: string;
  }>(
    `select id, owner_sub, name, created_at::text as created_at
     from threads where owner_sub = $1 order by created_at asc`,
    [ownerSub],
  );
  const out: Thread[] = [];
  for (const row of rows) {
    const tags = await sql<{ tag: string }>(
      `select tag from thread_tags where thread_id = $1 order by tag`,
      [row.id],
    );
    out.push({ ...row, tags: tags.map((t) => t.tag) });
  }
  return out;
}

export async function getThread(
  ownerSub: string,
  threadId: string,
): Promise<Thread | null> {
  const rows = await sql<{
    id: string;
    owner_sub: string;
    name: string;
    created_at: string;
  }>(
    `select id, owner_sub, name, created_at::text as created_at
     from threads where id = $1 and owner_sub = $2 limit 1`,
    [threadId, ownerSub],
  );
  const row = rows[0];
  if (!row) return null;
  const tags = await sql<{ tag: string }>(
    `select tag from thread_tags where thread_id = $1 order by tag`,
    [row.id],
  );
  return { ...row, tags: tags.map((t) => t.tag) };
}

export async function getRefreshInfo(): Promise<RefreshInfo> {
  const rows = await sql<{
    last_refreshed_at: string;
    using_sample: boolean;
    item_count: number;
    note: string;
  }>(
    `select last_refreshed_at::text as last_refreshed_at, using_sample, item_count, note
     from refresh_state where key = 'global' limit 1`,
  );
  return (
    rows[0] ?? {
      last_refreshed_at: new Date(0).toISOString(),
      using_sample: true,
      item_count: 0,
      note: "Never refreshed",
    }
  );
}

export function feedHasLivePosts(info: RefreshInfo): boolean {
  const match = info.note.match(/Purpose gate kept (\d+)/);
  return match != null && Number(match[1]) > 0;
}

export function isStale(info: RefreshInfo): boolean {
  return Date.now() - new Date(info.last_refreshed_at).getTime() > STALE_MS;
}

export async function refreshAll(force = false): Promise<RefreshInfo> {
  if (refreshInFlight) return refreshInFlight;
  if (!force) {
    const current = await getRefreshInfo();
    if (!isStale(current) && current.item_count > 0) return current;
  }

  refreshInFlight = (async () => {
    await ensureSources();
    await pruneOldItems();

    let ingest = await fetchLiveArticles();
    // Only replace the whole pool when live ingest produced nothing usable.
    if (ingest.usingSample && ingest.items.length < 5) {
      const sample = buildSampleItems();
      const { vectors } = await embedTexts(
        sample.map((i) => `${i.title}\n${i.summary}`),
      );
      ingest = {
        ...ingest,
        items: sample.map((item, i) => ({
          ...item,
          embedding: vectors[i] ?? null,
        })),
        embeddingMode: "local",
      };
    } else if (ingest.items.some((i) => !i.embedding)) {
      const { vectors } = await embedTexts(
        ingest.items.map((i) => `${i.title}\n${i.summary}`),
      );
      ingest = {
        ...ingest,
        items: ingest.items.map((item, i) => ({
          ...item,
          embedding: item.embedding ?? vectors[i] ?? null,
        })),
      };
    }

    const threads = await sql<{ id: string }>(`select id from threads`);
    const perThread: Array<{
      id: string;
      ranked: Awaited<ReturnType<typeof matchAndRank>>;
    }> = [];
    const candidateById = new Map<string, ArticleItem>();
    for (const thread of threads) {
      const tags = (
        await sql<{ tag: string }>(
          `select tag from thread_tags where thread_id = $1`,
          [thread.id],
        )
      ).map((t) => t.tag);
      const ranked = await matchAndRank(ingest.items, tags);
      perThread.push({ id: thread.id, ranked });
      for (const row of ranked) candidateById.set(row.item.id, row.item);
    }

    const docs: GateDocument[] = [...candidateById.values()].map((item) => {
      const source = sourceFor(item.source_id);
      return {
        itemId: item.id,
        url: item.url,
        title: item.title,
        summary: item.summary,
        sourceName: source.name,
        host: hostFromUrl(item.url),
        kind: source.kind,
      };
    });

    let keepIds: Set<string>;
    let gateNote = "";
    try {
      const decisions = await gateCandidates(docs, {
        rerank: rerankWithVoyage,
        cache: createSqlPurposeCache(),
        cutoff: PURPOSE_CUTOFF,
        voyageConfigured: voyageConfigured(),
        maxRerankCalls: RERANK_CALLS_PER_REQUEST,
      });
      keepIds = new Set(
        decisions.filter((decision) => decision.keep).map((decision) => decision.itemId),
      );
      gateNote = ` Purpose gate kept ${keepIds.size} of ${docs.length} candidates.`;
    } catch (error) {
      if (!(error instanceof PurposeGateError)) throw error;
      if (error.code === "deferred") schedulePurposeFollowUp();
      const counts = await sql<{ n: number }>(
        `select count(*)::int as n from thread_items`,
      );
      const existing = Number(counts[0]?.n ?? 0);
      if (existing > 0) {
        const previous = await getRefreshInfo();
        const extra = purposeAbortNote(error);
        const info: RefreshInfo = {
          ...previous,
          last_refreshed_at:
            error.code === "deferred" ? new Date().toISOString() : previous.last_refreshed_at,
          note:
            error.code === "deferred"
              ? `${ingest.note} ${extra}`.trim()
              : previous.note.includes(extra)
                ? previous.note
                : `${previous.note} ${extra}`.trim(),
        };
        await saveRefresh(info);
        return info;
      }
      keepIds = new Set(
        docs.filter((doc) => isPurposeBypassHost(doc.url)).map((doc) => doc.itemId),
      );
      const demoItems = ingest.items.filter((item) => keepIds.has(item.id));
      await upsertItems(demoItems);
      await writeThreadRankings(perThread, keepIds);
      const info: RefreshInfo = {
        last_refreshed_at: new Date().toISOString(),
        using_sample: true,
        item_count: demoItems.length,
        note: `${ingest.note} ${purposeAbortNote(error)} Demo hosts still render.`.trim(),
      };
      await saveRefresh(info);
      return info;
    }

    await upsertItems(ingest.items);
    await writeThreadRankings(perThread, keepIds);

    const info: RefreshInfo = {
      last_refreshed_at: new Date().toISOString(),
      using_sample: ingest.usingSample,
      item_count: ingest.items.length,
      note: `${ingest.note}${gateNote}`,
    };
    await saveRefresh(info);
    return info;
  })().finally(() => {
    refreshInFlight = null;
  });

  return refreshInFlight;
}

export async function ensureFreshCache(options?: {
  backgroundIfStale?: boolean;
}): Promise<RefreshInfo> {
  const info = await getRefreshInfo();
  if (info.item_count === 0) {
    return refreshAll(true);
  }
  if (isStale(info) && options?.backgroundIfStale !== false) {
    void refreshAll(false);
  }
  return info;
}

export async function getFeed(args: {
  ownerSub: string;
  threadId: string;
  mode: "top" | "all";
}): Promise<{ thread: Thread; items: FeedItem[]; refresh: RefreshInfo } | null> {
  const thread = await getThread(args.ownerSub, args.threadId);
  if (!thread) return null;

  await ensureFreshCache({ backgroundIfStale: true });
  const refresh = await getRefreshInfo();

  const limit = args.mode === "top" ? TOP_CAP : 200;
  const cutoff = new Date(
    Date.now() - RETENTION_DAYS * 86_400_000,
  ).toISOString();
  const rows = await sql<{
    id: string;
    url: string;
    title: string;
    summary: string;
    image_url: string | null;
    published_at: string;
    source_name: string;
    source_kind: "news" | "blog" | "youtube" | "linkedin";
    authority_score: number;
    engagement_score: number | null;
    fit_score: number;
    rank_score: number;
    matched_tags: string[] | null;
    keyword_score: number;
    semantic_score: number;
    is_vendor: boolean;
  }>(
    `select
       i.id, i.url, i.title, i.summary, i.image_url,
       i.published_at::text as published_at,
       s.name as source_name, s.kind as source_kind, s.authority_score,
       i.engagement_score, ti.fit_score, ti.rank_score, ti.matched_tags,
       ti.keyword_score, ti.semantic_score, i.is_vendor
     from thread_items ti
     join items i on i.id = ti.item_id
     join sources s on s.id = i.source_id
     where ti.thread_id = $1
       and i.published_at >= $3::timestamptz
       and i.vendor_penalty < 1
     order by ti.rank_score desc, i.published_at desc
     limit $2`,
    [args.threadId, limit, cutoff],
  );

  // If cache empty (first paint / thread created after last refresh), force once.
  if (rows.length === 0) {
    await refreshAll(true);
    return getFeedAfterRefresh(args, thread);
  }

  return {
    thread,
    refresh,
    items: mapFeedRows(rows),
  };
}

async function getFeedAfterRefresh(
  args: { ownerSub: string; threadId: string; mode: "top" | "all" },
  thread: Thread,
): Promise<{ thread: Thread; items: FeedItem[]; refresh: RefreshInfo }> {
  const refresh = await getRefreshInfo();
  const limit = args.mode === "top" ? TOP_CAP : 200;
  const cutoff = new Date(
    Date.now() - RETENTION_DAYS * 86_400_000,
  ).toISOString();
  const rows = await sql<{
    id: string;
    url: string;
    title: string;
    summary: string;
    image_url: string | null;
    published_at: string;
    source_name: string;
    source_kind: "news" | "blog" | "youtube" | "linkedin";
    authority_score: number;
    engagement_score: number | null;
    fit_score: number;
    rank_score: number;
    matched_tags: string[] | null;
    keyword_score: number;
    semantic_score: number;
    is_vendor: boolean;
  }>(
    `select
       i.id, i.url, i.title, i.summary, i.image_url,
       i.published_at::text as published_at,
       s.name as source_name, s.kind as source_kind, s.authority_score,
       i.engagement_score, ti.fit_score, ti.rank_score, ti.matched_tags,
       ti.keyword_score, ti.semantic_score, i.is_vendor
     from thread_items ti
     join items i on i.id = ti.item_id
     join sources s on s.id = i.source_id
     where ti.thread_id = $1
       and i.published_at >= $3::timestamptz
       and i.vendor_penalty < 1
     order by ti.rank_score desc, i.published_at desc
     limit $2`,
    [args.threadId, limit, cutoff],
  );

  return {
    thread,
    refresh,
    items: mapFeedRows(rows),
  };
}

function mapFeedRows(
  rows: Array<{
    id: string;
    url: string;
    title: string;
    summary: string;
    image_url: string | null;
    published_at: string;
    source_name: string;
    source_kind: "news" | "blog" | "youtube" | "linkedin";
    authority_score: number;
    engagement_score: number | null;
    fit_score: number;
    rank_score: number;
    matched_tags: string[] | null;
    keyword_score: number;
    semantic_score: number;
    is_vendor: boolean;
  }>,
): FeedItem[] {
  return rows.map((r) => ({
    id: r.id,
    url: r.url,
    title: r.title,
    summary: r.summary,
    image_url: r.image_url,
    published_at: r.published_at,
    source_name: r.source_name,
    source_kind: r.source_kind,
    authority_score: Number(r.authority_score),
    engagement_score:
      r.engagement_score == null ? null : Number(r.engagement_score),
    fit_score: Number(r.fit_score),
    rank_score: Number(r.rank_score),
    matched_tags: r.matched_tags ?? [],
    keyword_score: Number(r.keyword_score),
    semantic_score: Number(r.semantic_score),
    is_vendor: r.is_vendor,
  }));
}

function sourceFor(sourceId: string): { name: string; kind: string } {
  if (sourceId === "src-yt-search") {
    return { name: "YouTube search", kind: "youtube" };
  }
  const source = CURATED_SOURCES.find((candidate) => candidate.id === sourceId);
  return { name: source?.name ?? "Unknown", kind: source?.kind ?? "news" };
}

function purposeAbortNote(error: PurposeGateError): string {
  if (error.code === "missing_key") {
    return "Purpose gate left live items out. Voyage rerank-3 was not called.";
  }
  if (error.code === "uncalibrated") {
    return "Purpose gate left live items out. The positive-slice cutoff is not set.";
  }
  return `Purpose gate left live items out. ${error.message}`;
}

async function upsertItems(items: ArticleItem[]): Promise<void> {
  for (const item of items) {
    await sql(
      `insert into items (
         id, source_id, url, title, summary, image_url, published_at,
         engagement_score, is_vendor, vendor_penalty, content_hash, embedding
       ) values (
         $1,$2,$3,$4,$5,$6,$7::timestamptz,$8,$9,$10,$11,$12::jsonb
       )
       on conflict (url) do update set
         title = excluded.title,
         summary = excluded.summary,
         image_url = coalesce(excluded.image_url, items.image_url),
         published_at = excluded.published_at,
         engagement_score = excluded.engagement_score,
         is_vendor = excluded.is_vendor,
         vendor_penalty = excluded.vendor_penalty,
         content_hash = excluded.content_hash,
         embedding = excluded.embedding`,
      [
        item.id,
        item.source_id,
        item.url,
        item.title,
        item.summary,
        item.image_url,
        item.published_at,
        item.engagement_score,
        item.is_vendor,
        item.vendor_penalty,
        item.content_hash,
        item.embedding ? JSON.stringify(item.embedding) : null,
      ],
    );
  }
}

async function writeThreadRankings(
  perThread: Array<{
    id: string;
    ranked: Awaited<ReturnType<typeof matchAndRank>>;
  }>,
  keepIds: Set<string>,
): Promise<void> {
  for (const thread of perThread) {
    await sql(`delete from thread_items where thread_id = $1`, [thread.id]);
    for (const row of thread.ranked) {
      if (!keepIds.has(row.item.id)) continue;
      await sql(
        `insert into thread_items (
           thread_id, item_id, fit_score, rank_score, matched_tags,
           keyword_score, semantic_score
         ) values ($1,$2,$3,$4,$5,$6,$7)
         on conflict do nothing`,
        [
          thread.id,
          row.item.id,
          row.fitScore,
          row.rankScore,
          row.matchedTags,
          row.keywordScore,
          row.semanticScore,
        ],
      );
    }
  }
}

async function saveRefresh(info: RefreshInfo): Promise<void> {
  await sql(
    `insert into refresh_state (key, last_refreshed_at, using_sample, item_count, note)
     values ('global', $1::timestamptz, $2, $3, $4)
     on conflict (key) do update set
       last_refreshed_at = excluded.last_refreshed_at,
       using_sample = excluded.using_sample,
       item_count = excluded.item_count,
       note = excluded.note`,
    [info.last_refreshed_at, info.using_sample, info.item_count, info.note],
  );
}

async function pruneOldItems(): Promise<void> {
  const cutoff = new Date(
    Date.now() - RETENTION_DAYS * 86_400_000,
  ).toISOString();
  await sql(`delete from items where published_at < $1::timestamptz`, [
    cutoff,
  ]);
}

export class TagUpdateError extends Error {
  readonly code: "missing" | "empty";

  constructor(code: "missing" | "empty", message: string) {
    super(message);
    this.name = "TagUpdateError";
    this.code = code;
  }
}

function asEmbedding(value: unknown): number[] | null {
  if (typeof value === "string") {
    try {
      return asEmbedding(JSON.parse(value) as unknown);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(value) || value.length === 0) return null;
  const nums = value.map((entry) => Number(entry));
  if (nums.some((entry) => !Number.isFinite(entry))) return null;
  return nums;
}

async function loadRecentItems(): Promise<ArticleItem[]> {
  const cutoff = new Date(Date.now() - RETENTION_DAYS * 86_400_000).toISOString();
  const rows = await sql<{
    id: string;
    source_id: string;
    url: string;
    title: string;
    summary: string;
    image_url: string | null;
    published_at: string;
    engagement_score: number | null;
    is_vendor: boolean;
    vendor_penalty: number;
    content_hash: string;
    embedding: unknown;
  }>(
    `select id, source_id, url, title, summary, image_url,
            published_at::text as published_at, engagement_score, is_vendor,
            vendor_penalty, content_hash, embedding
     from items
     where published_at >= $1::timestamptz`,
    [cutoff],
  );
  return rows.map((row) => ({
    id: row.id,
    source_id: row.source_id,
    url: row.url,
    title: row.title,
    summary: row.summary,
    image_url: row.image_url,
    published_at: row.published_at,
    engagement_score:
      row.engagement_score == null ? null : Number(row.engagement_score),
    is_vendor: Boolean(row.is_vendor),
    vendor_penalty: Number(row.vendor_penalty),
    content_hash: row.content_hash,
    embedding: asEmbedding(row.embedding),
  }));
}

async function replaceTags(threadId: string, tags: string[]): Promise<void> {
  const current = await sql<{ tag: string }>(
    `select tag from thread_tags where thread_id = $1`,
    [threadId],
  );
  const next = new Set(tags);
  for (const row of current) {
    if (!next.has(row.tag)) {
      await sql(`delete from thread_tags where thread_id = $1 and tag = $2`, [
        threadId,
        row.tag,
      ]);
    }
  }
  for (const tag of tags) {
    await sql(
      `insert into thread_tags (thread_id, tag) values ($1, $2)
       on conflict do nothing`,
      [threadId, tag],
    );
  }
}

/**
 * Replace tags on a thread that already exists. The thread row stays.
 * Rankings are rewritten only after the purpose gate scores the new match.
 */
export async function updateThreadTags(
  ownerSub: string,
  threadId: string,
  rawTags: string[],
): Promise<Thread> {
  const existing = await getThread(ownerSub, threadId);
  if (!existing) {
    throw new TagUpdateError("missing", "That thread is not on this desk.");
  }
  const tags = normalizeTags(rawTags);
  if (tags.length === 0) {
    throw new TagUpdateError(
      "empty",
      "Add at least one tag. The thread was not changed.",
    );
  }

  const items = await loadRecentItems();
  let ranked: Awaited<ReturnType<typeof matchAndRank>> = [];
  let keepIds = new Set<string>();
  if (items.length > 0) {
    ranked = await matchAndRank(items, tags);
    const docs: GateDocument[] = ranked.map((row) => {
      const source = sourceFor(row.item.source_id);
      return {
        itemId: row.item.id,
        url: row.item.url,
        title: row.item.title,
        summary: row.item.summary,
        sourceName: source.name,
        host: hostFromUrl(row.item.url),
        kind: source.kind,
      };
    });
    const decisions = await gateCandidates(docs, {
      rerank: rerankWithVoyage,
      cache: createSqlPurposeCache(),
      cutoff: PURPOSE_CUTOFF,
      voyageConfigured: voyageConfigured(),
      maxRerankCalls: RERANK_CALLS_PER_REQUEST,
    });
    keepIds = new Set(
      decisions.filter((decision) => decision.keep).map((decision) => decision.itemId),
    );
  }

  await replaceTags(threadId, tags);
  await writeThreadRankings([{ id: threadId, ranked }], keepIds);
  const updated = await getThread(ownerSub, threadId);
  if (!updated) {
    throw new TagUpdateError("missing", "That thread is not on this desk.");
  }
  return updated;
}

export async function radarSnapshot(ownerSub: string): Promise<{
  threads: Thread[];
  posts: number;
  latest: Array<{
    id: string;
    title: string;
    source: string;
    published_at: string;
  }>;
}> {
  const threads = await listThreads(ownerSub);
  if (threads.length === 0) return { threads, posts: 0, latest: [] };
  const counts = await sql<{ n: number }>(
    `select count(*)::int as n
     from thread_items ti
     join threads t on t.id = ti.thread_id
     where t.owner_sub = $1`,
    [ownerSub],
  );
  const latest = await sql<{
    id: string;
    title: string;
    source: string;
    published_at: string;
  }>(
    `select i.id, i.title, s.name as source, i.published_at::text as published_at
     from thread_items ti
     join threads t on t.id = ti.thread_id
     join items i on i.id = ti.item_id
     join sources s on s.id = i.source_id
     where t.owner_sub = $1
     order by i.published_at desc
     limit 4`,
    [ownerSub],
  );
  return {
    threads,
    posts: Number(counts[0]?.n ?? 0),
    latest,
  };
}

export function newRequestId(): string {
  return randomUUID();
}
