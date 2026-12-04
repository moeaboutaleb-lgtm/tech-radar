import { WINDOW_DAYS } from "./window";

export const SWEEP_INTERVAL_MS = 24 * 60 * 60 * 1000;
export const BACKFILL_DAYS = WINDOW_DAYS;
/** A daily sweep reaches one day behind the last sweep, for pages indexed late. */
export const SWEEP_OVERLAP_DAYS = 1;

/**
 * Pages requested per tag per sweep. Brave: web 20 a page, news and video 50,
 * at most 10 pages. YouTube: 50 a page; search.list allows 100 calls a day.
 */
export const RESULTS_PER_TAG = {
  braveWebPages: 1,
  braveNewsPages: 1,
  braveVideoPages: 1,
  braveLinkedInPages: 1,
  youtubePages: 1,
} as const;

/** A separate Brave web query per tag, limited to public LinkedIn posts. */
export const LINKEDIN_QUERY = true;

/** Brave does not always report a date. An undated page cannot be placed in the 30-day window. */
export const DROP_UNDATED = true;

/** Official changelog and release-note pages are dropped before the gate. */
export const DROP_VENDOR_CHANGELOGS = true;
