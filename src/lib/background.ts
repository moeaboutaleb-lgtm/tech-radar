import { after } from "next/server";
import { needsRefresh, refreshAll, type RefreshTrigger } from "./store";
import type { RefreshInfo } from "./types";

function refreshLater(trigger: RefreshTrigger): void {
  after(async () => {
    try {
      await refreshAll(trigger);
    } catch (error) {
      console.error(
        "Background refresh failed:",
        error instanceof Error ? error.message : "unknown error",
      );
    }
  });
}

/**
 * Opening a page shows the cached feed. A stale feed refreshes after the
 * response is sent, so a tag search never holds the page. `after` is
 * best-effort: searches the time budget or the route's maxDuration cut off
 * resume on the next visit, because each finished search and gate score is saved.
 */
export function refreshAfterResponse(info: RefreshInfo): void {
  if (needsRefresh(info)) refreshLater("open");
}

/** A tag edit saved before its new tags' searches finished; finish them in the background. */
export function continueSearchAfterResponse(): void {
  refreshLater("continue");
}
