import type { ArticleItem } from "./types";

/**
 * v1: LinkedIn is a first-class source kind with labeled sample/manual
 * placeholders only. No unofficial scrape or login. When the user later
 * binds LINKEDIN_ACCESS_TOKEN (and optional LINKEDIN_ORG_ID), a future
 * refresh can swap this module for the official API client.
 */
export function linkedinConfigured(): boolean {
  return Boolean(process.env.LINKEDIN_ACCESS_TOKEN?.trim());
}

export async function fetchLinkedInPosts(): Promise<{
  items: ArticleItem[];
  note: string;
}> {
  // Intentionally empty in v1 — sample LinkedIn items are merged by ingestion.
  if (linkedinConfigured()) {
    return {
      items: [],
      note: "LINKEDIN_ACCESS_TOKEN is set, but the official LinkedIn client is not wired yet, so LinkedIn adds no posts.",
    };
  }
  return {
    items: [],
    note: "LinkedIn is not connected, so it adds no posts.",
  };
}
