import {
  PurposeGateError,
  RERANK_MODEL_ID,
  purposeQueryText,
} from "./purpose";

const ENDPOINT = "https://api.voyageai.com/v1/rerank";
/**
 * Voyage rerank-3 takes at most 1,000 documents and 600K tokens a request
 * (query tokens x documents + document tokens). The estimate below is rough,
 * so the budget keeps half of that as margin.
 */
export const RERANK_TOKEN_BUDGET = 300_000;
export const RERANK_MAX_DOCS = 1_000;
const MAX_ATTEMPTS = 4;

export function estimateRerankTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

/** Pack documents so one request stays inside the Voyage request limits. */
export function planRerankBatches(documents: string[], query: string): string[][] {
  const queryTokens = estimateRerankTokens(query);
  const batches: string[][] = [];
  let batch: string[] = [];
  let docTokens = 0;
  for (const document of documents) {
    const tokens = estimateRerankTokens(document);
    const next = batch.length + 1;
    const cost = queryTokens * next + docTokens + tokens;
    if (batch.length > 0 && (next > RERANK_MAX_DOCS || cost > RERANK_TOKEN_BUDGET)) {
      batches.push(batch);
      batch = [document];
      docTokens = tokens;
      continue;
    }
    batch.push(document);
    docTokens += tokens;
  }
  if (batch.length > 0) batches.push(batch);
  return batches;
}

export function voyageConfigured(): boolean {
  return Boolean(process.env.VOYAGE_API_KEY?.trim());
}

/**
 * Voyage rerank-3. The instruction is prepended to the query.
 * A missing key, an HTTP error, or a malformed body throws.
 * This function does not invent a score from keywords or from the local hash.
 */
export async function rerankWithVoyage(documents: string[]): Promise<number[]> {
  if (documents.length === 0) return [];
  const key = process.env.VOYAGE_API_KEY?.trim();
  if (!key) {
    throw new PurposeGateError("missing_key", "VOYAGE_API_KEY unset.");
  }

  const scores = new Array<number>(documents.length);
  const batches = planRerankBatches(documents, purposeQueryText());
  let start = 0;
  for (const part of batches) {
    let response: Response;
    try {
      response = await postRerank(key, part);
    } catch (error) {
      if (error instanceof PurposeGateError) throw error;
      throw new PurposeGateError(
        "provider",
        "Voyage rerank-3 could not be reached.",
      );
    }
    if (!response.ok) {
      throw new PurposeGateError(
        "provider",
        `Voyage rerank-3 returned HTTP ${response.status}.`,
      );
    }
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new PurposeGateError(
        "malformed",
        "Voyage rerank-3 returned malformed JSON.",
      );
    }
    const partScores = parseVoyageScores(body, part.length);
    for (let i = 0; i < partScores.length; i++) scores[start + i] = partScores[i]!;
    start += part.length;
  }
  return scores;
}

async function postRerank(key: string, documents: string[]): Promise<Response> {
  let lastStatus = 0;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: RERANK_MODEL_ID,
        query: purposeQueryText(),
        documents,
        truncation: true,
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (response.status !== 429) return response;
    lastStatus = response.status;
    const retryAfter = Number(response.headers.get("retry-after"));
    const waitMs =
      Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 2000 * 2 ** attempt;
    await new Promise((resolve) => setTimeout(resolve, Math.min(waitMs, 30_000)));
  }
  throw new PurposeGateError(
    "provider",
    `Voyage rerank-3 returned HTTP ${lastStatus}.`,
  );
}

export function parseVoyageScores(body: unknown, count: number): number[] {
  if (count === 0) return [];
  const data = (body as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) {
    throw new PurposeGateError(
      "malformed",
      "Voyage rerank-3 response has no data list.",
    );
  }
  const scores = new Array<number>(count).fill(Number.NaN);
  for (const entry of data) {
    const row = entry as { index?: unknown; relevance_score?: unknown };
    const index = row?.index;
    const score = row?.relevance_score;
    if (
      typeof index !== "number" ||
      !Number.isInteger(index) ||
      index < 0 ||
      index >= count
    ) {
      throw new PurposeGateError(
        "malformed",
        "Voyage rerank-3 returned an index outside the batch.",
      );
    }
    if (typeof score !== "number" || !Number.isFinite(score)) {
      throw new PurposeGateError(
        "malformed",
        "Voyage rerank-3 returned a non-numeric score.",
      );
    }
    if (Number.isFinite(scores[index])) {
      throw new PurposeGateError(
        "malformed",
        "Voyage rerank-3 returned a duplicate index.",
      );
    }
    scores[index] = score;
  }
  if (scores.some((score) => !Number.isFinite(score))) {
    throw new PurposeGateError(
      "malformed",
      "Voyage rerank-3 omitted a document score.",
    );
  }
  return scores;
}
