import { cosineSimilarity } from "./embeddings";

export type MatchResult = {
  keywordScore: number;
  semanticScore: number;
  fitScore: number;
  matchedTags: string[];
};

export function keywordMatch(
  title: string,
  summary: string,
  tags: string[],
): { score: number; matchedTags: string[] } {
  const hay = `${title} ${summary}`.toLowerCase();
  const matched: string[] = [];
  let score = 0;

  for (const tag of tags) {
    const t = tag.toLowerCase().trim();
    if (!t) continue;
    const exact = new RegExp(
      `(^|[^a-z0-9])${escapeRegExp(t)}([^a-z0-9]|$)`,
      "i",
    );
    if (exact.test(hay)) {
      matched.push(tag);
      score += title.toLowerCase().includes(t) ? 1 : 0.7;
      continue;
    }
    // Multi-word tags: require all tokens nearby
    const parts = t.split(/\s+/).filter(Boolean);
    if (parts.length > 1 && parts.every((p) => hay.includes(p))) {
      matched.push(tag);
      score += 0.55;
    }
  }

  const max = Math.max(tags.length, 1);
  return { score: Math.min(1, score / max), matchedTags: matched };
}

export function hybridMatch(args: {
  title: string;
  summary: string;
  tags: string[];
  itemEmbedding: number[] | null;
  tagEmbeddings: number[][];
}): MatchResult {
  const kw = keywordMatch(args.title, args.summary, args.tags);
  let semanticScore = 0;
  if (args.itemEmbedding && args.tagEmbeddings.length > 0) {
    const sims = args.tagEmbeddings.map((te) =>
      cosineSimilarity(args.itemEmbedding!, te),
    );
    semanticScore = Math.max(...sims);
  }

  // Hybrid: keyword gate + semantic boost. Require some signal.
  const fitScore = Math.min(
    1,
    kw.score * 0.55 + semanticScore * 0.45 + (kw.matchedTags.length ? 0.08 : 0),
  );

  return {
    keywordScore: kw.score,
    semanticScore,
    fitScore,
    matchedTags: kw.matchedTags,
  };
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
