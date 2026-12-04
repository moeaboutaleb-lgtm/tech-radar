import { embedTexts } from "./embeddings";
import { hybridMatch } from "./matching";
import { computeRankScore, crossCoverageScore } from "./ranking";
import { ALL_SOURCES } from "./sources";
import type { ArticleItem } from "./types";

const EMBED_CHUNK = 256;

export async function embedInChunks(texts: string[]): Promise<number[][]> {
  const vectors: number[][] = [];
  for (let start = 0; start < texts.length; start += EMBED_CHUNK) {
    const { vectors: part } = await embedTexts(texts.slice(start, start + EMBED_CHUNK));
    vectors.push(...part);
  }
  return vectors;
}

/**
 * Rank every candidate for a thread. Nothing is dropped here: admission is
 * the purpose gate alone. The hybrid keyword + semantic fit only orders posts.
 */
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
  const sourceById = new Map(ALL_SOURCES.map((s) => [s.id, s]));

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
    const foundBy = item.tags?.filter((tag) => tags.includes(tag)) ?? [];
    return {
      item,
      fitScore: match.fitScore,
      rankScore,
      matchedTags: foundBy.length > 0 ? foundBy : match.matchedTags,
      keywordScore: match.keywordScore,
      semanticScore: match.semanticScore,
    };
  });

  return ranked.sort((a, b) => b.rankScore - a.rankScore);
}
