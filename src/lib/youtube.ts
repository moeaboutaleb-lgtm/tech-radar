import {
  type FetchLike,
  type SearchHit,
  SearchProviderError,
  parsePublished,
  readSearchKey,
  youtubeThumb,
} from "./search";
import { plainText } from "./text";

const ENDPOINT = "https://www.googleapis.com/youtube/v3/search";
const PAGE_SIZE = 50;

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

/** YouTube Data API search.list for one tag. Each page is one call against the daily search quota. */
export async function searchYoutube(args: {
  query: string;
  publishedAfter: Date;
  pages: number;
  fetchImpl?: FetchLike;
}): Promise<SearchHit[]> {
  const pages = Math.max(0, Math.floor(args.pages));
  if (pages === 0) return [];
  const key = readSearchKey("YOUTUBE_API_KEY");
  const fetchImpl = args.fetchImpl ?? fetch;
  const hits: SearchHit[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < pages; page += 1) {
    const url = new URL(ENDPOINT);
    url.searchParams.set("part", "snippet");
    url.searchParams.set("type", "video");
    url.searchParams.set("maxResults", String(PAGE_SIZE));
    url.searchParams.set("order", "relevance");
    url.searchParams.set("safeSearch", "strict");
    url.searchParams.set("q", args.query);
    url.searchParams.set("publishedAfter", args.publishedAfter.toISOString());
    if (pageToken) url.searchParams.set("pageToken", pageToken);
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
      throw new SearchProviderError(
        `YouTube Data API returned HTTP ${response.status}${reason ? ` (${reason})` : ""}.`,
      );
    }
    if (!body) throw new SearchProviderError("YouTube Data API returned malformed JSON.");

    for (const item of body.items ?? []) {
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
    pageToken = body.nextPageToken;
    if (!pageToken) break;
  }
  return hits;
}
