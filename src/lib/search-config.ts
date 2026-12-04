import { WINDOW_DAYS } from "./window";

/** Opening the hub searches a tag again once its last search is a day old. */
export const SWEEP_INTERVAL_MS = 24 * 60 * 60 * 1000;
export const BACKFILL_DAYS = WINDOW_DAYS;

/**
 * Brave pages per query. The next page is fetched only while the previous
 * page came back full of results inside the day being searched.
 */
export const MAX_PAGES_PER_QUERY = 10;

/** YouTube search.list calls allowed per day; the quota resets at midnight Pacific. */
export const YOUTUBE_DAILY_SEARCHES = 100;

/** Manual Refresh skips a tag already searched earlier on this calendar day. */
export const SEARCH_DAY_TIME_ZONE = "America/Los_Angeles";

/** One refresh stops starting new searches after this long; the rest resumes on the next refresh. */
export const SWEEP_TIME_BUDGET_MS = 150_000;
/** A tag edit waits this long for its new tags' searches before saving. */
export const TAG_EDIT_SEARCH_BUDGET_MS = 45_000;

/** Brave queries in flight at once. Each query still fetches its pages in order. */
export const BRAVE_CONCURRENCY = 8;

/** GDELT asks for at most one request every 5 seconds. */
export const GDELT_SPACING_MS = 5_500;
export const GDELT_MAX_RECORDS = 250;
/** GDELT searches every language by default; Brave defaults to English. */
export const GDELT_SOURCE_LANG = "english";

/** A separate Brave web query per tag, limited to public LinkedIn posts. */
export const LINKEDIN_QUERY = true;

/** Brave does not always report a date. An undated page cannot be placed in the 30-day window. */
export const DROP_UNDATED = true;

/** Official changelog and release-note pages are dropped before the gate. */
export const DROP_VENDOR_CHANGELOGS = true;
