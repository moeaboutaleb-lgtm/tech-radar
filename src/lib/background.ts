import { after } from "next/server";
import { needsRefresh, refreshAll } from "./store";
import type { RefreshInfo } from "./types";

/**
 * Opening a page shows the cached feed. A stale feed refreshes after the
 * response is sent, so a tag sweep never holds the page. `after` is
 * best-effort: a sweep cut off by the route's maxDuration resumes on the
 * next visit, because each tag's sweep and each gate score is saved as it finishes.
 */
export function refreshAfterResponse(info: RefreshInfo): void {
  if (!needsRefresh(info)) return;
  after(async () => {
    try {
      await refreshAll(false);
    } catch (error) {
      console.error(
        "Background refresh failed:",
        error instanceof Error ? error.message : "unknown error",
      );
    }
  });
}
