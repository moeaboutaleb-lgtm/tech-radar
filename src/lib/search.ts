import type { SourceKind } from "./types";

export type SearchProvider =
  | "brave-web"
  | "brave-news"
  | "brave-video"
  | "brave-linkedin"
  | "youtube"
  | "gdelt";

export type SearchHit = {
  provider: SearchProvider;
  url: string;
  title: string;
  summary: string;
  image_url: string | null;
  published_at: string | null;
  publisher: string;
  kind: SourceKind;
};

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export const SEARCH_KEY_NAMES = ["BRAVE_SEARCH_API_KEY", "YOUTUBE_API_KEY"] as const;

export class SearchKeyError extends Error {
  readonly missing: string[];

  constructor(missing: string[]) {
    super(
      `Tag search stopped: ${missing.join(" and ")} ${missing.length === 1 ? "is" : "are"} not set.`,
    );
    this.name = "SearchKeyError";
    this.missing = missing;
  }
}

export class SearchProviderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SearchProviderError";
  }
}

export function missingSearchKeys(
  env: Record<string, string | undefined> = process.env,
): string[] {
  return SEARCH_KEY_NAMES.filter((name) => !env[name]?.trim());
}

export function readSearchKey(name: (typeof SEARCH_KEY_NAMES)[number]): string {
  const value = process.env[name]?.trim();
  if (!value) throw new SearchKeyError([name]);
  return value;
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

function hostIs(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

/** No X/Twitter sources. */
export function isXHost(url: string): boolean {
  const host = hostOf(url);
  return hostIs(host, "x.com") || hostIs(host, "twitter.com") || host === "t.co";
}

export function isYoutubeHost(url: string): boolean {
  const host = hostOf(url);
  return hostIs(host, "youtube.com") || host === "youtu.be";
}

export function kindFor(url: string, provider: SearchProvider): SourceKind {
  if (isYoutubeHost(url)) return "youtube";
  if (hostIs(hostOf(url), "linkedin.com")) return "linkedin";
  if (provider === "brave-news" || provider === "gdelt") return "news";
  return "blog";
}

/** Brave page ages are ISO dates, sometimes without a zone; those are UTC. */
export function parsePublished(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const zoned = /[zZ]$|[+-]\d{2}:?\d{2}$/.test(trimmed) || !trimmed.includes("T")
    ? trimmed
    : `${trimmed}Z`;
  const date = new Date(zoned);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function youtubeVideoId(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.hostname.toLowerCase() === "youtu.be") {
      return u.pathname.replace(/^\//, "").split("/")[0] || null;
    }
    if (!isYoutubeHost(url)) return null;
    const v = u.searchParams.get("v");
    if (v) return v;
    const parts = u.pathname.split("/").filter(Boolean);
    for (const marker of ["shorts", "embed", "live"]) {
      const index = parts.indexOf(marker);
      if (index >= 0 && parts[index + 1]) return parts[index + 1]!;
    }
  } catch {
    return null;
  }
  return null;
}

/** One URL per YouTube video, so Brave and the YouTube API land on the same row. */
export function canonicalUrl(url: string): string {
  const id = youtubeVideoId(url);
  return id ? `https://www.youtube.com/watch?v=${id}` : url;
}

export function youtubeThumb(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

export function utcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** A span of time one search covers: start inclusive, end inclusive. */
export type TimeWindow = { start: Date; end: Date };

export function inWindow(publishedAt: string | null, window: TimeWindow): boolean {
  if (!publishedAt) return false;
  const time = new Date(publishedAt).getTime();
  return time >= window.start.getTime() && time <= window.end.getTime();
}
