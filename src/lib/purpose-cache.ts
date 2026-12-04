import { INSTRUCTION_VERSION, RERANK_MODEL_ID } from "./purpose";

/**
 * Cache space for near-duplicate reuse. Character 5-grams, not the 64-d
 * topical hash: that hash puts a sale blurb much closer to a tutorial.
 * A hit requires cosine >= SEMANTIC_MATCH_MIN on this space, plus the
 * same instruction version, rerank model, and cache space.
 *
 * 0.999 sits above the slice's one-character edits (about 0.998) and above
 * a tutorial with a sale sentence grafted on (about 0.993). Identical text
 * is cosine 1 and can hit. Anything less is a miss and is scored again.
 */
export const CACHE_SPACE = "c5-512-v1";
export const SEMANTIC_MATCH_MIN = 0.999;

const DIMS = 512;
const NGRAM = 5;

export type CacheKey = {
  fingerprint: string;
  instructionVersion: string;
  modelId: string;
  cacheSpace: string;
};

export type CacheRow = CacheKey & {
  score: number;
  vector: number[];
  similarity: number | null;
  neighborFingerprint: string | null;
};

export type PurposeCache = {
  getExact(key: CacheKey): Promise<CacheRow | null>;
  nearest(
    key: CacheKey,
    vector: number[],
  ): Promise<{ row: CacheRow; similarity: number } | null>;
  insert(rows: CacheRow[]): Promise<void>;
};

export function cacheVector(text: string): number[] {
  const vec = new Array<number>(DIMS).fill(0);
  const collapsed = text.toLowerCase().replace(/\s+/g, " ");
  const padded =
    collapsed.length < NGRAM ? collapsed + " ".repeat(NGRAM) : collapsed;
  for (let i = 0; i <= padded.length - NGRAM; i++) {
    const gram = padded.slice(i, i + NGRAM);
    let h = 2166136261;
    for (const ch of gram) {
      h ^= ch.codePointAt(0)!;
      h = Math.imul(h, 16777619) >>> 0;
    }
    const sign = (h & 1) === 0 ? 1 : -1;
    vec[h % DIMS] += sign;
  }
  return l2(vec);
}

export function cacheCosine(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  let dot = 0;
  for (let i = 0; i < n; i++) dot += a[i]! * b[i]!;
  return dot;
}

export function isSemanticHit(similarity: number): boolean {
  return similarity >= SEMANTIC_MATCH_MIN;
}

export function createMemoryPurposeCache(): PurposeCache {
  const rows: CacheRow[] = [];

  function sameScope(row: CacheRow, key: CacheKey): boolean {
    return (
      row.instructionVersion === key.instructionVersion &&
      row.modelId === key.modelId &&
      row.cacheSpace === key.cacheSpace
    );
  }

  return {
    async getExact(key) {
      return (
        rows.find(
          (row) => sameScope(row, key) && row.fingerprint === key.fingerprint,
        ) ?? null
      );
    },
    async nearest(key, vector) {
      let best: { row: CacheRow; similarity: number } | null = null;
      for (const row of rows) {
        if (!sameScope(row, key) || row.fingerprint === key.fingerprint) {
          continue;
        }
        const similarity = cacheCosine(vector, row.vector);
        if (!best || similarity > best.similarity) best = { row, similarity };
      }
      return best;
    },
    async insert(incoming) {
      for (const row of incoming) {
        const existing = rows.findIndex(
          (current) =>
            sameScope(current, row) && current.fingerprint === row.fingerprint,
        );
        if (existing === -1) rows.push(row);
      }
    },
  };
}

export function defaultCacheKey(fingerprint: string): CacheKey {
  return {
    fingerprint,
    instructionVersion: INSTRUCTION_VERSION,
    modelId: RERANK_MODEL_ID,
    cacheSpace: CACHE_SPACE,
  };
}

function l2(vec: number[]): number[] {
  let sum = 0;
  for (const value of vec) sum += value * value;
  const norm = Math.sqrt(sum) || 1;
  return vec.map((value) => value / norm);
}

export type CollisionSide = {
  id: string;
  title: string;
  subset: string;
  document: string;
};

export type CollisionPair = {
  cosine: number;
  hit: boolean;
  fromId: string;
  fromTitle: string;
  fromSubset: string;
  toId: string;
  toTitle: string;
  toSubset: string;
};

export type CollisionReport = {
  semanticMatchMin: number;
  cacheSpace: string;
  crossMax: CollisionPair | null;
  reverseMax: CollisionPair | null;
  sales: CollisionPair[];
  graftMax: number;
  dropTokenMax: number;
  oneCharMax: number;
  identical: number;
  cacheKeepsSale: boolean;
  cacheDropsRelevant: boolean;
  nearCopyWouldHit: boolean;
};

/**
 * All-pairs measurement. Order of scoring does not hide a collision:
 * a hit means a sale could reuse a tutorial score, or a tutorial could
 * reuse a sale score, if that neighbor were already cached.
 */
export function measureSemanticCollisions(args: {
  relevant: CollisionSide[];
  sales: CollisionSide[];
}): CollisionReport {
  const relevant = args.relevant.map(withVector);
  const sales = args.sales.map(withVector);
  const salesPairs: CollisionPair[] = [];
  let crossMax: CollisionPair | null = null;
  let reverseMax: CollisionPair | null = null;

  for (const sale of sales) {
    let best: CollisionPair | null = null;
    for (const post of relevant) {
      const pair = pairOf(sale, post);
      if (!best || pair.cosine > best.cosine) best = pair;
    }
    if (best) {
      salesPairs.push(best);
      if (!crossMax || best.cosine > crossMax.cosine) crossMax = best;
    }
  }

  for (const post of relevant) {
    for (const sale of sales) {
      const pair = pairOf(post, sale);
      if (!reverseMax || pair.cosine > reverseMax.cosine) reverseMax = pair;
    }
  }

  let graftMax = 0;
  let dropTokenMax = 0;
  let oneCharMax = 0;
  let identical = 1;
  for (const post of relevant) {
    const base = post.vector;
    identical = Math.min(identical, cacheCosine(base, cacheVector(post.document)));
    graftMax = Math.max(
      graftMax,
      cacheCosine(base, cacheVector(`${post.document} It goes on sale today for $299.`)),
    );
    dropTokenMax = Math.max(
      dropTokenMax,
      cacheCosine(base, cacheVector(dropEveryEighthToken(post.document))),
    );
    oneCharMax = Math.max(
      oneCharMax,
      cacheCosine(base, cacheVector(changeMiddleCharacter(post.document))),
    );
  }

  const cacheKeepsSale = salesPairs.some((pair) => pair.hit);
  const cacheDropsRelevant = reverseMax?.hit ?? false;
  const nearCopyWouldHit =
    graftMax >= SEMANTIC_MATCH_MIN ||
    dropTokenMax >= SEMANTIC_MATCH_MIN ||
    oneCharMax >= SEMANTIC_MATCH_MIN;

  return {
    semanticMatchMin: SEMANTIC_MATCH_MIN,
    cacheSpace: CACHE_SPACE,
    crossMax,
    reverseMax,
    sales: salesPairs,
    graftMax,
    dropTokenMax,
    oneCharMax,
    identical,
    cacheKeepsSale,
    cacheDropsRelevant,
    nearCopyWouldHit,
  };
}

function withVector(side: CollisionSide): CollisionSide & { vector: number[] } {
  return { ...side, vector: cacheVector(side.document) };
}

function pairOf(
  from: CollisionSide & { vector: number[] },
  to: CollisionSide & { vector: number[] },
): CollisionPair {
  const cosine = cacheCosine(from.vector, to.vector);
  return {
    cosine,
    hit: isSemanticHit(cosine),
    fromId: from.id,
    fromTitle: from.title,
    fromSubset: from.subset,
    toId: to.id,
    toTitle: to.title,
    toSubset: to.subset,
  };
}

function dropEveryEighthToken(text: string): string {
  return text
    .split(/\s+/)
    .filter((_, index) => index % 8 !== 0)
    .join(" ");
}

function changeMiddleCharacter(text: string): string {
  if (text.length === 0) return "x";
  const chars = [...text];
  const mid = Math.floor(chars.length / 2);
  chars[mid] = chars[mid] === "x" ? "q" : "x";
  return chars.join("");
}
