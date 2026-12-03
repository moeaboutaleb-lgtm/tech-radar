import { createHash } from "node:crypto";
import type { ArticleItem } from "./types";

export function youtubeConfigured(): boolean {
  return Boolean(process.env.YOUTUBE_API_KEY?.trim());
}

export function youtubeThumb(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

export function extractYoutubeId(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.hostname.includes("youtu.be")) {
      return u.pathname.replace(/^\//, "").split("/")[0] || null;
    }
    if (u.searchParams.get("v")) return u.searchParams.get("v");
    const parts = u.pathname.split("/").filter(Boolean);
    const shortIdx = parts.indexOf("shorts");
    if (shortIdx >= 0 && parts[shortIdx + 1]) return parts[shortIdx + 1]!;
    const embedIdx = parts.indexOf("embed");
    if (embedIdx >= 0 && parts[embedIdx + 1]) return parts[embedIdx + 1]!;
  } catch {
    return null;
  }
  return null;
}

/**
 * Optional enrichment: search recent videos by tag query when YOUTUBE_API_KEY is set.
 */
export async function fetchYoutubeSearchItems(
  tags: string[],
): Promise<ArticleItem[]> {
  const key = process.env.YOUTUBE_API_KEY?.trim();
  if (!key) return [];

  const query = tags.slice(0, 4).join(" OR ");
  const publishedAfter = new Date(
    Date.now() - 30 * 86_400_000,
  ).toISOString();
  const url = new URL("https://www.googleapis.com/youtube/v3/search");
  url.searchParams.set("part", "snippet");
  url.searchParams.set("type", "video");
  url.searchParams.set("maxResults", "25");
  url.searchParams.set("order", "relevance");
  url.searchParams.set("safeSearch", "strict");
  url.searchParams.set("q", query);
  url.searchParams.set("publishedAfter", publishedAfter);
  url.searchParams.set("key", key);

  try {
    const res = await fetch(url, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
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
    };

    const out: ArticleItem[] = [];
    for (const item of data.items ?? []) {
      const videoId = item.id?.videoId;
      const sn = item.snippet;
      if (!videoId || !sn?.title || !sn.publishedAt) continue;
      const link = `https://www.youtube.com/watch?v=${videoId}`;
      const content_hash = createHash("sha256")
        .update(`${link}|${sn.title}`)
        .digest("hex")
        .slice(0, 24);
      const thumb =
        sn.thumbnails?.high?.url ||
        sn.thumbnails?.medium?.url ||
        sn.thumbnails?.default?.url ||
        youtubeThumb(videoId);
      out.push({
        id: `item-${content_hash}`,
        source_id: "src-yt-search",
        url: link,
        title: sn.title,
        summary: (sn.description || sn.channelTitle || "").slice(0, 500),
        image_url: thumb,
        published_at: new Date(sn.publishedAt).toISOString(),
        engagement_score: null,
        is_vendor: false,
        vendor_penalty: 0,
        content_hash,
        embedding: null,
      });
    }
    return out;
  } catch {
    return [];
  }
}
