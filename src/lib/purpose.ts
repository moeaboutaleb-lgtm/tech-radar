import { createHash } from "node:crypto";

/**
 * Standing purpose instruction. The cache key includes the version.
 * Muse Charm is not named. There is no token blocklist:
 * a course, blog, or story for a builder stays when the reranker
 * scores it as relevant, even if the wording mentions a launch or a price.
 */
export const PURPOSE_INSTRUCTION =
  "Score a document as relevant only when a developer finishes with something to build, cite, or try: a method to implement, a measured result or failure analysis, a paper's idea, or a software feature a developer can build, install, or call. This includes a course, a tutorial, a paper analysis or critique, a design inside a roundup, and a short release note that shows a feature. An explainer that reports an error rate and why that measurement does not match how people actually behave is as relevant as a tutorial.";

export const PURPOSE_QUERY =
  "Tutorials, engineering writeups, and new technical approaches for a working developer.";

export const INSTRUCTION_VERSION = "purpose-v2";
export const RERANK_MODEL_ID = "rerank-3";

/**
 * Lowest purpose-v2 score on the agreed relevant slice.
 * Above 0.2925622761249542 and at the top of the band that keeps every
 * relevant post and drops Muse Charm and the gadget blurbs.
 * A post stays when its score is greater than or equal to this value.
 * This is not the 5th percentile.
 */
export const PURPOSE_CUTOFF = 0.32177603244781494;

export type PurposeGateCode =
  | "missing_key"
  | "provider"
  | "malformed"
  | "uncalibrated"
  | "deferred";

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
 * Linear interpolation (type 7) at 5%. Not the purpose-gate cutoff.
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
