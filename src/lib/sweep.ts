import { braveFreshness, searchBrave } from "./brave";
import {
  BACKFILL_DAYS,
  DROP_UNDATED,
  DROP_VENDOR_CHANGELOGS,
  LINKEDIN_QUERY,
  RESULTS_PER_TAG,
  SWEEP_INTERVAL_MS,
  SWEEP_OVERLAP_DAYS,
} from "./search-config";
import {
  type FetchLike,
  type SearchHit,
  SearchKeyError,
  SearchProviderError,
  isXHost,
  missingSearchKeys,
} from "./search";
import { shouldHardExclude, vendorSignal } from "./vendor";
import { searchYoutube } from "./youtube";

const DAY_MS = 86_400_000;

export type SweepWindow = { start: Date; end: Date };

export type TagSweep = {
  tag: string;
  window: SweepWindow;
  hits: Array<SearchHit & { published_at: string }>;
  found: number;
  undated: number;
  xDropped: number;
  changelogDropped: number;
  errors: string[];
};

export function isSweepDue(lastSweptAt: Date | null, now: Date): boolean {
  return lastSweptAt == null || now.getTime() - lastSweptAt.getTime() >= SWEEP_INTERVAL_MS;
}

/** A tag never swept, or last swept before the window, gets the full 30-day backfill. */
export function sweepWindow(lastSweptAt: Date | null, now: Date): SweepWindow {
  const backfillStart = new Date(now.getTime() - BACKFILL_DAYS * DAY_MS);
  if (lastSweptAt == null) return { start: backfillStart, end: now };
  const resume = new Date(lastSweptAt.getTime() - SWEEP_OVERLAP_DAYS * DAY_MS);
  return { start: resume > backfillStart ? resume : backfillStart, end: now };
}

export function requireSearchKeys(): void {
  const missing = missingSearchKeys();
  if (missing.length > 0) throw new SearchKeyError(missing);
}

/**
 * Every search for one tag. A provider that fails leaves its error here and
 * the other providers' posts still count; the caller does not mark the tag swept.
 */
export async function sweepTag(
  tag: string,
  window: SweepWindow,
  deps: { fetchImpl?: FetchLike; now?: Date } = {},
): Promise<TagSweep> {
  const now = deps.now ?? new Date();
  const freshness = braveFreshness(window.start, window.end);
  const runs: Array<{ label: string; run: () => Promise<SearchHit[]> }> = [
    {
      label: "Brave web",
      run: () =>
        searchBrave({
          endpoint: "web",
          provider: "brave-web",
          query: tag,
          freshness,
          pages: RESULTS_PER_TAG.braveWebPages,
          fetchImpl: deps.fetchImpl,
        }),
    },
    {
      label: "Brave news",
      run: () =>
        searchBrave({
          endpoint: "news",
          provider: "brave-news",
          query: tag,
          freshness,
          pages: RESULTS_PER_TAG.braveNewsPages,
          fetchImpl: deps.fetchImpl,
        }),
    },
    {
      label: "Brave video",
      run: () =>
        searchBrave({
          endpoint: "videos",
          provider: "brave-video",
          query: tag,
          freshness,
          pages: RESULTS_PER_TAG.braveVideoPages,
          fetchImpl: deps.fetchImpl,
        }),
    },
    {
      label: "YouTube",
      run: () =>
        searchYoutube({
          query: tag,
          publishedAfter: window.start,
          pages: RESULTS_PER_TAG.youtubePages,
          fetchImpl: deps.fetchImpl,
        }),
    },
  ];
  if (LINKEDIN_QUERY) {
    runs.push({
      label: "Brave LinkedIn",
      run: () =>
        searchBrave({
          endpoint: "web",
          provider: "brave-linkedin",
          query: `${tag} site:linkedin.com/posts`,
          freshness,
          pages: RESULTS_PER_TAG.braveLinkedInPages,
          fetchImpl: deps.fetchImpl,
        }),
    });
  }

  const settled = await Promise.allSettled(runs.map((entry) => entry.run()));
  const errors: string[] = [];
  const raw: SearchHit[] = [];
  settled.forEach((result, index) => {
    if (result.status === "fulfilled") {
      raw.push(...result.value);
      return;
    }
    const error = result.reason;
    if (error instanceof SearchKeyError) throw error;
    errors.push(
      error instanceof SearchProviderError
        ? error.message
        : `${runs[index]!.label} search failed.`,
    );
  });

  const retentionStart = now.getTime() - BACKFILL_DAYS * DAY_MS;
  const byUrl = new Map<string, SearchHit & { published_at: string }>();
  let undated = 0;
  let xDropped = 0;
  let changelogDropped = 0;
  for (const hit of raw) {
    if (isXHost(hit.url)) {
      xDropped += 1;
      continue;
    }
    if (DROP_VENDOR_CHANGELOGS && shouldHardExclude(vendorSignal(hit.url).penalty)) {
      changelogDropped += 1;
      continue;
    }
    if (hit.published_at == null && DROP_UNDATED) {
      undated += 1;
      continue;
    }
    const published = hit.published_at ?? now.toISOString();
    const time = new Date(published).getTime();
    if (time < retentionStart || time > now.getTime() + DAY_MS) continue;
    const previous = byUrl.get(hit.url);
    if (!previous || (previous.provider !== "youtube" && hit.provider === "youtube")) {
      byUrl.set(hit.url, { ...hit, published_at: published });
    }
  }

  return {
    tag,
    window,
    hits: [...byUrl.values()],
    found: raw.length,
    undated,
    xDropped,
    changelogDropped,
    errors,
  };
}
