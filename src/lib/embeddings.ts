import OpenAI from "openai";

const MODEL = "text-embedding-3-small";

export function embeddingsConfigured(): boolean {
  return Boolean(process.env.OPENAI_API_KEY?.trim());
}

/** Deterministic bag-of-words style vector used when no API key is set. */
export function localEmbedding(text: string, dims = 64): number[] {
  const vec = new Array(dims).fill(0);
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  for (const token of tokens) {
    let h = 2166136261;
    for (let i = 0; i < token.length; i++) {
      h ^= token.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    const idx = Math.abs(h) % dims;
    vec[idx] += 1;
  }
  return l2Normalize(vec);
}

export async function embedTexts(texts: string[]): Promise<{
  vectors: number[][];
  mode: "openai" | "local";
}> {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key || texts.length === 0) {
    return {
      vectors: texts.map((t) => localEmbedding(t)),
      mode: "local",
    };
  }

  try {
    const client = new OpenAI({ apiKey: key });
    const res = await client.embeddings.create({
      model: MODEL,
      input: texts.map((t) => t.slice(0, 8000)),
    });
    const vectors = res.data
      .sort((a, b) => a.index - b.index)
      .map((d) => l2Normalize(d.embedding));
    return { vectors, mode: "openai" };
  } catch {
    return {
      vectors: texts.map((t) => localEmbedding(t)),
      mode: "local",
    };
  }
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  if (n === 0) return 0;
  let dot = 0;
  for (let i = 0; i < n; i++) dot += a[i]! * b[i]!;
  return Math.max(0, Math.min(1, dot));
}

function l2Normalize(vec: number[]): number[] {
  let sum = 0;
  for (const v of vec) sum += v * v;
  const norm = Math.sqrt(sum) || 1;
  return vec.map((v) => v / norm);
}
