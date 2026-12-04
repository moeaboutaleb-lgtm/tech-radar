import {
  BACKFILL_DAYS,
  DROP_UNDATED,
  DROP_VENDOR_CHANGELOGS,
  LINKEDIN_QUERY,
  SEARCH_DAY_TIME_ZONE,
  SWEEP_INTERVAL_MS,
} from "./search-config";
import {
  type SearchHit,
  SearchKeyError,
  type TimeWindow,
  isXHost,
  missingSearchKeys,
  utcDate,
} from "./search";
import { shouldHardExclude, vendorSignal } from "./vendor";

const DAY_MS = 86_400_000;

/** Each channel keeps its own "searched through" time per tag, so one failure retries only itself. */
export type Channel =
  | "brave-web"
  | "brave-news"
  | "brave-video"
  | "brave-linkedin"
  | "youtube"
  | "gdelt";

export type BraveChannel = Extract<Channel, `brave-${string}`>;

export function braveChannels(): BraveChannel[] {
  const channels: BraveChannel[] = ["brave-web", "brave-news", "brave-video"];
  if (LINKEDIN_QUERY) channels.push("brave-linkedin");
  return channels;
}

export function allChannels(): Channel[] {
  return [...braveChannels(), "youtube", "gdelt"];
}

export type Slice = { freshness: string; window: TimeWindow };

/** Where a channel's next search starts: after what it already covered, never before the 30-day window. */
export function coverageStart(coveredThrough: Date | null, now: Date): Date {
  const floor = new Date(now.getTime() - BACKFILL_DAYS * DAY_MS);
  return coveredThrough && coveredThrough > floor ? coveredThrough : floor;
}

/**
 * Brave searches one day per query. The latest 24 hours use the past-day
 * filter. Each earlier UTC day not yet covered (a new tag's 30-day backfill,
 * or days the hub was not opened) is its own single-day query, oldest first.
 * A day only partly uncovered is searched with its window narrowed to the gap.
 */
export function braveSlices(coveredThrough: Date | null, now: Date): Slice[] {
  const from = coverageStart(coveredThrough, now);
  const pdStart = new Date(now.getTime() - DAY_MS);
  const slices: Slice[] = [];
  let day = new Date(`${utcDate(from)}T00:00:00.000Z`);
  while (day < pdStart) {
    const dayEnd = new Date(day.getTime() + DAY_MS - 1);
    const start = from > day ? from : day;
    const end = dayEnd < pdStart ? dayEnd : pdStart;
    if (start < end) {
      const date = utcDate(day);
      slices.push({ freshness: `${date}to${date}`, window: { start, end } });
    }
    day = new Date(day.getTime() + DAY_MS);
  }
  slices.push({ freshness: "pd", window: { start: pdStart, end: now } });
  return slices;
}

/** Opening the hub searches a channel again once its last search is a day old. */
export function isDue(coveredThrough: Date | null, now: Date): boolean {
  return coveredThrough == null || now.getTime() - coveredThrough.getTime() >= SWEEP_INTERVAL_MS;
}

/** The calendar day a search belongs to, in the desk's time zone. */
export function searchDay(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: SEARCH_DAY_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** Manual Refresh skips a channel that already searched this tag earlier today. */
export function searchedToday(coveredThrough: Date | null, now: Date): boolean {
  return coveredThrough != null && searchDay(coveredThrough) === searchDay(now);
}

export function requireSearchKeys(): void {
  const missing = missingSearchKeys();
  if (missing.length > 0) throw new SearchKeyError(missing);
}

export type Screened = {
  kept: Array<SearchHit & { published_at: string }>;
  undated: number;
  xDropped: number;
  changelogDropped: number;
};

/** What is left out before the gate: X/Twitter, vendor changelogs, undated results, and anything outside 30 days. */
export function screenHits(hits: SearchHit[], now: Date): Screened {
  const retentionStart = now.getTime() - BACKFILL_DAYS * DAY_MS;
  const byUrl = new Map<string, SearchHit & { published_at: string }>();
  let undated = 0;
  let xDropped = 0;
  let changelogDropped = 0;
  for (const hit of hits) {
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
  return { kept: [...byUrl.values()], undated, xDropped, changelogDropped };
}
