import type { SearchProvider } from "./search";
import type { Source } from "./types";

/**
 * Collection is tag search across any publisher: Brave web, news, and video,
 * public LinkedIn posts that Brave has indexed, the YouTube Data API, and
 * GDELT news search.
 * Each post keeps its own publisher. No X/Twitter.
 */
export const SEARCH_SOURCES: Record<SearchProvider, Omit<Source, "active">> = {
  "brave-web": {
    id: "src-brave-web",
    name: "Brave web search",
    feed_url: "brave://web",
    kind: "blog",
    authority_score: 0.75,
  },
  "brave-news": {
    id: "src-brave-news",
    name: "Brave news search",
    feed_url: "brave://news",
    kind: "news",
    authority_score: 0.75,
  },
  "brave-video": {
    id: "src-brave-video",
    name: "Brave video search",
    feed_url: "brave://videos",
    kind: "youtube",
    authority_score: 0.75,
  },
  "brave-linkedin": {
    id: "src-brave-linkedin",
    name: "LinkedIn via Brave",
    feed_url: "brave://web/linkedin-posts",
    kind: "linkedin",
    authority_score: 0.75,
  },
  youtube: {
    id: "src-yt-search",
    name: "YouTube search",
    feed_url: "youtube://search",
    kind: "youtube",
    authority_score: 0.75,
  },
  gdelt: {
    id: "src-gdelt",
    name: "GDELT news search",
    feed_url: "gdelt://doc",
    kind: "news",
    authority_score: 0.75,
  },
};

export const ALL_SOURCES = Object.values(SEARCH_SOURCES);
