import {
  PurposeGateError,
  RERANK_MODEL_ID,
  purposeQueryText,
} from "./purpose";

const ENDPOINT = "https://api.voyageai.com/v1/rerank";
const CHUNK = 32;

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
  for (let start = 0; start < documents.length; start += CHUNK) {
    const part = documents.slice(start, start + CHUNK);
    let response: Response;
    try {
      response = await fetch(ENDPOINT, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({
          model: RERANK_MODEL_ID,
          query: purposeQueryText(),
          documents: part,
          truncation: true,
        }),
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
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
  }
  return scores;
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
