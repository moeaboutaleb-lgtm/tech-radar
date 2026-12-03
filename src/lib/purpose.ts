import { createHash } from "node:crypto";

/**
 * Standing purpose instruction. Fixed before scores are read.
 * Muse Charm is not in this text. There is no token blocklist:
 * a course, blog, or story for a builder stays when the reranker
 * scores it as relevant, even if the wording mentions a launch or a price.
 */
export const PURPOSE_INSTRUCTION =
  "Relevant only when the point is to teach a method, explain a design or a result, or present a new technical approach a working developer can apply. Irrelevant when the point is a product launch, a price, a discount, or advice to buy, including AI gadgets and wearables. A tutorial or engineering walkthrough stays relevant when a launch is only the occasion. Sharing a topic with AI is not enough.";

export const PURPOSE_QUERY =
  "Tutorials, engineering writeups, and new technical approaches for a working developer.";

export const INSTRUCTION_VERSION = "purpose-v1";
export const RERANK_MODEL_ID = "rerank-3";

/**
 * 5th percentile of Voyage scores on the positive slice.
 * Null until that call has been made. Do not fill this from keywords.
 */
export const PURPOSE_CUTOFF: number | null = null;

export type PurposeGateCode =
  | "missing_key"
  | "provider"
  | "malformed"
  | "uncalibrated";

export class PurposeGateError extends Error {
  readonly code: PurposeGateCode;

  constructor(code: PurposeGateCode, message: string) {
    super(message);
    this.name = "PurposeGateError";
    this.code = code;
  }
}

/** Instruction prepended to the query. Voyage rerank-3 has no instruction field. */
export function purposeQueryText(): string {
  return `${PURPOSE_INSTRUCTION}\n${PURPOSE_QUERY}`;
}

export type PurposeDocumentInput = {
  url: string;
  title: string;
  summary: string;
  sourceName: string;
  host: string;
  kind: string;
};

export function collapseSpace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

export function hostFromUrl(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}

/** Demo rows only. The bypass is the host, not a word list, and it does not cover theverge.com. */
export function isPurposeBypassHost(url: string): boolean {
  const host = hostFromUrl(url);
  return host === "example.com" || host.endsWith(".example.com");
}

export function buildPurposeDocument(input: PurposeDocumentInput): string {
  return [
    `Source: ${collapseSpace(input.sourceName)}`,
    `Host: ${input.host.toLowerCase()}`,
    `Kind: ${collapseSpace(input.kind)}`,
    `Title: ${collapseSpace(input.title)}`,
    `Summary: ${collapseSpace(input.summary)}`,
  ].join("\n");
}

function normalizeUrl(url: string): string {
  const trimmed = url.trim();
  try {
    const parsed = new URL(trimmed);
    parsed.hostname = parsed.hostname.toLowerCase();
    parsed.hash = "";
    return parsed.toString();
  } catch {
    return collapseSpace(trimmed);
  }
}

/** Normalized URL, title, summary, source name, and host. The instruction version is a separate key part. */
export function purposeFingerprint(input: PurposeDocumentInput): string {
  const payload = [
    normalizeUrl(input.url),
    collapseSpace(input.title),
    collapseSpace(input.summary),
    collapseSpace(input.sourceName),
    input.host.toLowerCase(),
  ].join("\n");
  return createHash("sha256").update(payload).digest("hex");
}

export function purposeCacheKey(parts: {
  fingerprint: string;
  instructionVersion: string;
  modelId: string;
  cacheSpace: string;
}): string {
  return [
    parts.fingerprint,
    parts.instructionVersion,
    parts.modelId,
    parts.cacheSpace,
  ].join("|");
}

/**
 * Linear interpolation (type 7) at 5%. Items with score >= this value stay.
 * Computed from the positive slice only, before any negative item is scored.
 */
export function fifthPercentile(scores: number[]): number {
  if (scores.length === 0) {
    throw new PurposeGateError(
      "uncalibrated",
      "The positive slice has no scores.",
    );
  }
  const sorted = [...scores].sort((a, b) => a - b);
  const position = 0.05 * (sorted.length - 1);
  const low = Math.floor(position);
  const high = Math.ceil(position);
  const lowScore = sorted[low]!;
  if (low === high) return lowScore;
  const weight = position - low;
  return lowScore * (1 - weight) + sorted[high]! * weight;
}
