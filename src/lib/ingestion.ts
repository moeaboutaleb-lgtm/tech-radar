import { createHash } from "node:crypto";
import Parser from "rss-parser";
import { embedTexts, embeddingsConfigured } from "./embeddings";
import { fetchLinkedInPosts, linkedinConfigured } from "./linkedin";
import { hybridMatch } from "./matching";
import { computeRankScore, crossCoverageScore } from "./ranking";
import { buildSampleItems, buildSampleLinkedInItems, buildSampleYoutubeItems } from "./sample-data";
import { CURATED_SOURCES, RSS_SOURCES } from "./sources";
import type { ArticleItem } from "./types";
import { shouldHardExclude, vendorSignal } from "./vendor";
import {
  extractYoutubeId,
  fetchYoutubeSearchItems,
  youtubeConfigured,
  youtubeThumb,
} from "./youtube";

const parser = new Parser({
  timeout: 12_000,
  headers: {
    "user-agent": "TechRadarBot/1.0 (+https://cursor.com; private aggregator)",
    accept: "application/rss+xml, application/atom+xml, application/xml, text/xml",
  },
  customFields: {
    item: [
      ["media:content", "mediaContent", { keepArray: true }],
      ["media:thumbnail", "mediaThumbnail", { keepArray: true }],
      ["media:group", "mediaGroup"],
      ["yt:videoId", "ytVideoId"],
      ["content:encoded", "contentEncoded"],
    ],
  },
});

export type IngestResult = {
  items: ArticleItem[];
  usingSample: boolean;
  note: string;
  embeddingMode: "openai" | "local" | "none";
};

type RawFeedItem = {
  title?: string;
  link?: string;
  isoDate?: string;
  pubDate?: string;
  contentSnippet?: string;
  content?: string;
  summary?: string;
  contentEncoded?: string;
  ytVideoId?: string;
  enclosure?: { url?: string; type?: string };
  mediaContent?: Array<{ $?: { url?: string; medium?: string; type?: string } }>;
  mediaThumbnail?: Array<{ $?: { url?: string } }>;
};

const SEED_TAGS = ["ai", "llm", "semantic layer", "context engineering"];

export async function fetchLiveArticles(): Promise<IngestResult> {
  const collected: ArticleItem[] = [];
  let feedFailures = 0;
  const notes: string[] = [];

  await Promise.all(
    RSS_SOURCES.map(async (source) => {
      try {
        const feed = await parser.parseURL(source.feed_url);
        for (const entry of (feed.items ?? []) as RawFeedItem[]) {
          const url = (entry.link ?? "").trim();
          const title = (entry.title ?? "").trim();
          if (!url || !title) continue;

          const published = parseDate(entry.isoDate || entry.pubDate);
          if (!published) continue;
          if (Date.now() - published.getTime() > 30 * 86_400_000) continue;

          const summary = (
            entry.contentSnippet ||
            entry.summary ||
            stripHtml(entry.contentEncoded || entry.content || "")
          )
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 500);

          let image_url = extractImage(entry);
          if (source.kind === "youtube") {
            const vid = entry.ytVideoId || extractYoutubeId(url);
            if (vid) image_url = youtubeThumb(vid);
          }

          const vendor = vendorSignal(url);
          if (shouldHardExclude(vendor.penalty)) continue;

          const content_hash = createHash("sha256")
            .update(`${url}|${title}`)
            .digest("hex")
            .slice(0, 24);

          collected.push({
            id: `item-${content_hash}`,
            source_id: source.id,
            url,
            title,
            summary,
            image_url,
            published_at: published.toISOString(),
            engagement_score: null,
            is_vendor: vendor.isVendor,
            vendor_penalty: vendor.penalty,
            content_hash,
            embedding: null,
          });
        }
      } catch {
        feedFailures += 1;
      }
    }),
  );

  // Optional YouTube Data API search enrichment
  if (youtubeConfigured()) {
    const ytSearch = await fetchYoutubeSearchItems(SEED_TAGS);
    collected.push(...ytSearch);
    notes.push(`YouTube API search added ${ytSearch.length} videos.`);
  } else {
    notes.push("YOUTUBE_API_KEY unset — using channel Atom feeds + sample videos if needed.");
  }

  // LinkedIn API (or empty → samples later)
  const linkedIn = await fetchLinkedInPosts();
  collected.push(...linkedIn.items);
  notes.push(linkedIn.note);

  // Dedupe by URL
  const byUrl = new Map<string, ArticleItem>();
  for (const item of collected) {
    const prev = byUrl.get(item.url);
    if (!prev || prev.published_at < item.published_at) byUrl.set(item.url, item);
  }
  let items = [...byUrl.values()];

  const hasYoutube = items.some((i) =>
    CURATED_SOURCES.find((s) => s.id === i.source_id)?.kind === "youtube" ||
    i.source_id === "src-yt-search" ||
    i.url.includes("youtube.com") ||
    i.url.includes("youtu.be"),
  );
  const hasLinkedIn = items.some(
    (i) =>
      i.source_id === "src-linkedin-radar" || i.url.includes("linkedin.com"),
  );

  let usingPartialSample = false;
  if (!hasYoutube) {
    items.push(...buildSampleYoutubeItems());
    usingPartialSample = true;
  }
  if (!hasLinkedIn) {
    items.push(...buildSampleLinkedInItems());
    usingPartialSample = true;
  }

  if (items.length < 5) {
    const sample = buildSampleItems();
    return {
      items: sample,
      usingSample: true,
      note:
        feedFailures > 0
          ? `Live sources returned too few items (${items.length}); showing labeled sample data. ${notes.join(" ")}`
          : `Live sources unavailable; showing labeled sample data. ${notes.join(" ")}`,
      embeddingMode: "none",
    };
  }

  // Cap ingested pool before embedding
  items = items
    .sort(
      (a, b) =>
        new Date(b.published_at).getTime() - new Date(a.published_at).getTime(),
    )
    .slice(0, 160);

  const { vectors, mode } = await embedTexts(
    items.map((i) => `${i.title}\n${i.summary}`),
  );
  items = items.map((item, idx) => ({
    ...item,
    embedding: vectors[idx] ?? null,
  }));

  // usingSample means the UI should show the sample banner (partial OK).
  const usingSample = usingPartialSample;

  return {
    items,
    usingSample,
    note: [
      embeddingsConfigured()
        ? `Ingested ${items.length} items with OpenAI embeddings (${feedFailures} feed errors).`
        : `Ingested ${items.length} items with local hybrid matching (${feedFailures} feed errors). OPENAI_API_KEY unset.`,
      ...notes,
      usingPartialSample
        ? "Some source types fell back to labeled sample items."
        : "",
    ]
      .filter(Boolean)
      .join(" "),
    embeddingMode: mode,
  };
}

export async function matchAndRank(
  items: ArticleItem[],
  tags: string[],
): Promise<
  Array<{
    item: ArticleItem;
    fitScore: number;
    rankScore: number;
    matchedTags: string[];
    keywordScore: number;
    semanticScore: number;
  }>
> {
  const { vectors: tagEmbeddings } = await embedTexts(tags);
  const titles = items.map((i) => i.title);
  const sourceById = new Map(CURATED_SOURCES.map((s) => [s.id, s]));
  // Virtual search source
  sourceById.set("src-yt-search", {
    id: "src-yt-search",
    name: "YouTube search",
    feed_url: "youtube://search",
    kind: "youtube",
    authority_score: 0.75,
  });

  const ranked = items.map((item) => {
    const match = hybridMatch({
      title: item.title,
      summary: item.summary,
      tags,
      itemEmbedding: item.embedding,
      tagEmbeddings,
    });
    const source = sourceById.get(item.source_id) ?? {
      id: item.source_id,
      name: "Unknown",
      feed_url: "",
      kind: "news" as const,
      authority_score: 0.5,
    };
    const cross = crossCoverageScore(item.title, titles);
    const rankScore = computeRankScore({
      item,
      source,
      fitScore: match.fitScore,
      crossCoverage: cross,
    });
    return {
      item,
      fitScore: match.fitScore,
      rankScore,
      matchedTags: match.matchedTags,
      keywordScore: match.keywordScore,
      semanticScore: match.semanticScore,
    };
  });

  return ranked
    .filter((r) => r.fitScore >= 0.22 || r.matchedTags.length > 0)
    .sort((a, b) => b.rankScore - a.rankScore);
}

function parseDate(value?: string): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, " ");
}

function extractImage(entry: RawFeedItem): string | null {
  const enclosure = entry.enclosure;
  if (enclosure?.url && (!enclosure.type || enclosure.type.startsWith("image"))) {
    return enclosure.url;
  }
  const media = entry.mediaContent ?? [];
  for (const m of media) {
    const url = m.$?.url;
    if (
      url &&
      (m.$?.medium === "image" ||
        m.$?.type?.startsWith("image") ||
        /\.(jpg|jpeg|png|webp|gif)(\?|$)/i.test(url))
    ) {
      return url;
    }
  }
  const thumbs = entry.mediaThumbnail ?? [];
  for (const t of thumbs) {
    if (t.$?.url) return t.$.url;
  }
  const html = entry.contentEncoded || entry.content || "";
  const match = html.match(/<img[^>]+src=["']([^"']+)["']/i);
  return match?.[1] ?? null;
}
