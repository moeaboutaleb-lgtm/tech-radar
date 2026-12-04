import {
  type FetchLike,
  type SearchHit,
  SearchProviderError,
  type TimeWindow,
  inWindow,
  parsePublished,
  readSearchKey,
  youtubeThumb,
} from "./search";
import { plainText } from "./text";

const ENDPOINT = "https://www.googleapis.com/youtube/v3/search";
export const YOUTUBE_PAGE_SIZE = 50;

type YoutubeBody = {
  nextPageToken?: string;
  items?: Array<{
    id?: { videoId?: string };
    snippet?: {
      title?: string;
      description?: string;
      publishedAt?: string;
      channelTitle?: string;
      thumbnails?: {
        high?: { url?: string };
        medium?: { url?: string };
        default?: { url?: string };
      };
    };
  }>;
  error?: { errors?: Array<{ reason?: string }> };
};

/** The daily search quota is spent; no more YouTube searches until it resets. */
export class YoutubeQuotaError extends SearchProviderError {
  constructor() {
    super("YouTube Data API daily quota is used up.");
    this.name = "YoutubeQuotaError";
  }
}

export type YoutubePage = {
  hits: SearchHit[];
  /** Set only when this page came back full of in-window videos and YouTube has another page. */
  nextPageToken: string | null;
};

/** One search.list call: one page of one tag's search, one unit of the daily search quota. */
export async function searchYoutubePage(args: {
  query: string;
  window: TimeWindow;
  pageToken?: string | null;
  fetchImpl?: FetchLike;
}): Promise<YoutubePage> {
  const key = readSearchKey("YOUTUBE_API_KEY");
  const fetchImpl = args.fetchImpl ?? fetch;
  const url = new URL(ENDPOINT);
  url.searchParams.set("part", "snippet");
  url.searchParams.set("type", "video");
  url.searchParams.set("maxResults", String(YOUTUBE_PAGE_SIZE));
  url.searchParams.set("order", "relevance");
  url.searchParams.set("safeSearch", "strict");
  url.searchParams.set("q", args.query);
  url.searchParams.set("publishedAfter", args.window.start.toISOString());
  url.searchParams.set("publishedBefore", args.window.end.toISOString());
  if (args.pageToken) url.searchParams.set("pageToken", args.pageToken);
  url.searchParams.set("key", key);

  let response: Response;
  try {
    response = await fetchImpl(url.toString(), {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new SearchProviderError("YouTube Data API could not be reached.");
  }
  const body = (await response.json().catch(() => null)) as YoutubeBody | null;
  if (!response.ok) {
    const reason = body?.error?.errors?.[0]?.reason;
    if (reason === "quotaExceeded" || reason === "dailyLimitExceeded") {
      throw new YoutubeQuotaError();
    }
    throw new SearchProviderError(
      `YouTube Data API returned HTTP ${response.status}${reason ? ` (${reason})` : ""}.`,
    );
  }
  if (!body) throw new SearchProviderError("YouTube Data API returned malformed JSON.");

  const items = body.items ?? [];
  const hits: SearchHit[] = [];
  for (const item of items) {
    const videoId = item.id?.videoId;
    const snippet = item.snippet;
    const title = plainText(snippet?.title ?? "");
    if (!videoId || !title) continue;
    hits.push({
      provider: "youtube",
      url: `https://www.youtube.com/watch?v=${videoId}`,
      title,
      summary: plainText(snippet?.description ?? "").slice(0, 500),
      image_url:
        snippet?.thumbnails?.high?.url ||
        snippet?.thumbnails?.medium?.url ||
        snippet?.thumbnails?.default?.url ||
        youtubeThumb(videoId),
      published_at: parsePublished(snippet?.publishedAt),
      publisher: plainText(snippet?.channelTitle ?? "") || "YouTube",
      kind: "youtube",
    });
  }
  const full =
    items.length >= YOUTUBE_PAGE_SIZE &&
    hits.length === items.length &&
    hits.every((hit) => inWindow(hit.published_at, args.window));
  return { hits, nextPageToken: full ? body.nextPageToken ?? null : null };
}
