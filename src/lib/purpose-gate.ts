import {
  CACHE_SPACE,
  type CacheRow,
  type PurposeCache,
  cacheVector,
  isSemanticHit,
} from "./purpose-cache";
import {
  INSTRUCTION_VERSION,
  PurposeGateError,
  RERANK_MODEL_ID,
  type PurposeDocumentInput,
  PURPOSE_CUTOFF,
  buildPurposeDocument,
  isPurposeBypassHost,
  purposeFingerprint,
  purposeQueryText,
} from "./purpose";
import { planRerankBatches } from "./rerank";

export type GateDocument = PurposeDocumentInput & {
  itemId: string;
};

export type ScoreAssignment = {
  itemId: string;
  document: string;
  fingerprint: string;
  score: number;
  via: "exact" | "semantic" | "voyage";
  similarity: number | null;
  neighborFingerprint: string | null;
};

export type GateDecision = {
  itemId: string;
  keep: boolean;
  score: number | null;
  via: "bypass" | "exact" | "semantic" | "voyage";
  fingerprint: string;
  similarity: number | null;
  neighborFingerprint: string | null;
};

type Prepared = GateDocument & {
  document: string;
  fingerprint: string;
  vector: number[];
};

/**
 * Score each document once. Exact fingerprint hits and semantic hits
 * do not call the reranker. Misses are scored by the caller-supplied
 * reranker, which is Voyage rerank-3 on the live path.
 * Items in one batch do not reuse each other's scores: a near-copy
 * that arrives with its neighbor is scored again.
 */
export async function assignScores(
  docs: GateDocument[],
  deps: {
    rerank: (documents: string[]) => Promise<number[]>;
    cache: PurposeCache;
    instructionVersion?: string;
    modelId?: string;
    /** Stop after this many rerank calls and keep the scores already saved. */
    maxRerankCalls?: number;
  },
): Promise<ScoreAssignment[]> {
  const instructionVersion = deps.instructionVersion ?? INSTRUCTION_VERSION;
  const modelId = deps.modelId ?? RERANK_MODEL_ID;
  const prepared = docs.map((doc) => prepare(doc));
  const assignments: Array<ScoreAssignment | undefined> = new Array(docs.length);
  const pending: number[] = [];
  const reused: CacheRow[] = [];

  for (let i = 0; i < prepared.length; i++) {
    const doc = prepared[i]!;
    const key = {
      fingerprint: doc.fingerprint,
      instructionVersion,
      modelId,
      cacheSpace: CACHE_SPACE,
    };
    const exact = await deps.cache.getExact(key);
    if (exact) {
      assignments[i] = assignment(doc, exact.score, "exact", 1, exact.fingerprint);
      continue;
    }
    const neighbor = await deps.cache.nearest(key, doc.vector);
    if (neighbor && isSemanticHit(neighbor.similarity)) {
      assignments[i] = assignment(
        doc,
        neighbor.row.score,
        "semantic",
        neighbor.similarity,
        neighbor.row.fingerprint,
      );
      reused.push({
        ...key,
        score: neighbor.row.score,
        vector: doc.vector,
        similarity: neighbor.similarity,
        neighborFingerprint: neighbor.row.fingerprint,
      });
      continue;
    }
    pending.push(i);
  }

  if (reused.length > 0) await deps.cache.insert(reused);

  if (pending.length > 0) {
    const documents = pending.map((index) => prepared[index]!.document);
    const batches = planRerankBatches(documents, purposeQueryText());
    let offset = 0;
    let calls = 0;
    for (const part of batches) {
      if (deps.maxRerankCalls != null && calls >= deps.maxRerankCalls) {
        throw new PurposeGateError(
          "deferred",
          `Voyage rerank-3 saved ${calls} score batch${calls === 1 ? "" : "es"}. ${pending.length - offset} candidates still need a score. The next refresh continues.`,
        );
      }
      const scores = await deps.rerank(part);
      if (
        scores.length !== part.length ||
        scores.some((score) => typeof score !== "number" || !Number.isFinite(score))
      ) {
        throw new PurposeGateError(
          "malformed",
          "Reranker returned a score set that does not match the documents.",
        );
      }
      const fresh: CacheRow[] = [];
      for (let k = 0; k < part.length; k++) {
        const index = pending[offset + k]!;
        const doc = prepared[index]!;
        const score = scores[k]!;
        assignments[index] = assignment(doc, score, "voyage", null, null);
        fresh.push({
          fingerprint: doc.fingerprint,
          instructionVersion,
          modelId,
          cacheSpace: CACHE_SPACE,
          score,
          vector: doc.vector,
          similarity: null,
          neighborFingerprint: null,
        });
      }
      await deps.cache.insert(fresh);
      offset += part.length;
      calls += 1;
    }
  }
  return assignments.map((row) => {
    if (!row) {
      throw new PurposeGateError(
        "malformed",
        "A document finished scoring without a score.",
      );
    }
    return row;
  });
}

/**
 * Positives are scored before `rest`. The cutoff is the fixed purpose-v2
 * threshold, not a percentile of these scores. `rest` may reuse a positive
 * score only through the semantic cache.
 */
export async function scorePositivesThenRest(
  positives: GateDocument[],
  rest: GateDocument[],
  deps: {
    rerank: (documents: string[]) => Promise<number[]>;
    cache: PurposeCache;
  },
): Promise<{
  cutoff: number;
  positives: ScoreAssignment[];
  rest: ScoreAssignment[];
}> {
  const positiveScores = await assignScores(positives, deps);
  const cutoff = PURPOSE_CUTOFF;
  const restScores = await assignScores(rest, deps);
  return { cutoff, positives: positiveScores, rest: restScores };
}

/**
 * Live admission. example.com skips the gate. Every other host needs a
 * rerank score and a cutoff from the positive slice. A missing key or a
 * missing cutoff throws, which leaves the previous feed in place.
 * Nothing here drops an item because of a word.
 */
export async function gateCandidates(
  docs: GateDocument[],
  deps: {
    rerank: (documents: string[]) => Promise<number[]>;
    cache: PurposeCache;
    cutoff: number | null;
    voyageConfigured: boolean;
    maxRerankCalls?: number;
  },
): Promise<GateDecision[]> {
  const live = docs.filter((doc) => !isPurposeBypassHost(doc.url));
  if (live.length > 0 && deps.cutoff == null) {
    throw new PurposeGateError(
      "uncalibrated",
      "Purpose cutoff is unset. Live items stay out until Voyage rerank-3 scores the positive slice.",
    );
  }

  const scored =
    live.length === 0
      ? []
      : await assignScores(live, {
          cache: deps.cache,
          maxRerankCalls: deps.maxRerankCalls,
          rerank: async (documents) => {
            if (!deps.voyageConfigured) {
              throw new PurposeGateError("missing_key", "VOYAGE_API_KEY unset.");
            }
            return deps.rerank(documents);
          },
        });
  const byId = new Map(scored.map((row) => [row.itemId, row]));
  const cutoff = deps.cutoff;

  return docs.map((doc) => {
    if (isPurposeBypassHost(doc.url)) {
      return {
        itemId: doc.itemId,
        keep: true,
        score: null,
        via: "bypass" as const,
        fingerprint: purposeFingerprint(doc),
        similarity: null,
        neighborFingerprint: null,
      };
    }
    const row = byId.get(doc.itemId);
    if (!row || cutoff == null) {
      throw new PurposeGateError(
        "malformed",
        "A live item has no purpose score.",
      );
    }
    return {
      itemId: row.itemId,
      keep: row.score >= cutoff,
      score: row.score,
      via: row.via,
      fingerprint: row.fingerprint,
      similarity: row.similarity,
      neighborFingerprint: row.neighborFingerprint,
    };
  });
}

/**
 * Posts already scored at or above the cutoff. Demo hosts are never admitted.
 * A post with no saved score stays out, including one the previous feed showed.
 */
export async function selectAdmitted(
  docs: GateDocument[],
  cache: PurposeCache,
  cutoff: number,
): Promise<Set<string>> {
  const admitted = new Set<string>();
  for (const doc of docs) {
    if (isPurposeBypassHost(doc.url)) continue;
    const row = prepare(doc);
    const exact = await cache.getExact({
      fingerprint: row.fingerprint,
      instructionVersion: INSTRUCTION_VERSION,
      modelId: RERANK_MODEL_ID,
      cacheSpace: CACHE_SPACE,
    });
    if (exact && exact.score >= cutoff) admitted.add(doc.itemId);
  }
  return admitted;
}

function prepare(doc: GateDocument): Prepared {
  const document = buildPurposeDocument(doc);
  return {
    ...doc,
    document,
    fingerprint: purposeFingerprint(doc),
    vector: cacheVector(document),
  };
}

function assignment(
  doc: Prepared,
  score: number,
  via: ScoreAssignment["via"],
  similarity: number | null,
  neighborFingerprint: string | null,
): ScoreAssignment {
  return {
    itemId: doc.itemId,
    document: doc.document,
    fingerprint: doc.fingerprint,
    score,
    via,
    similarity,
    neighborFingerprint,
  };
}
