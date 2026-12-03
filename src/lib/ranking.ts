import type { ArticleItem, Source } from "./types";

const MS_DAY = 86_400_000;

export function computeRankScore(args: {
  item: Pick<
    ArticleItem,
    "published_at" | "engagement_score" | "vendor_penalty" | "is_vendor"
  >;
  source: Pick<Source, "authority_score">;
  fitScore: number;
  crossCoverage: number;
}): number {
  const ageDays =
    (Date.now() - new Date(args.item.published_at).getTime()) / MS_DAY;
  const recency = Math.exp(-ageDays / 10); // soft half-life ~7d emphasis

  const engagement =
    args.item.engagement_score != null
      ? clamp01(args.item.engagement_score)
      : null;

  const authorityFallback =
    args.source.authority_score * 0.7 + clamp01(args.crossCoverage) * 0.3;

  const popularity = engagement ?? authorityFallback;

  const raw =
    popularity * 0.35 +
    args.fitScore * 0.4 +
    recency * 0.25 -
    args.item.vendor_penalty * 0.5;

  return Math.max(0, raw);
}

export function crossCoverageScore(
  title: string,
  allTitles: string[],
): number {
  const norm = normalizeTitle(title);
  if (!norm) return 0;
  let hits = 0;
  for (const other of allTitles) {
    const o = normalizeTitle(other);
    if (!o || o === norm) continue;
    if (tokenOverlap(norm, o) >= 0.55) hits += 1;
  }
  return clamp01(hits / 3);
}

function normalizeTitle(t: string): string {
  return t
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenOverlap(a: string, b: string): number {
  const as = new Set(a.split(" ").filter((w) => w.length > 2));
  const bs = new Set(b.split(" ").filter((w) => w.length > 2));
  if (as.size === 0 || bs.size === 0) return 0;
  let inter = 0;
  for (const w of as) if (bs.has(w)) inter += 1;
  return inter / Math.min(as.size, bs.size);
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}
