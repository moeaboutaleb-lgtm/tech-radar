import { sql } from "./db";
import type { CacheRow, PurposeCache } from "./purpose-cache";
import { cacheCosine } from "./purpose-cache";

type ScoreRow = {
  fingerprint: string;
  instruction_version: string;
  model_id: string;
  cache_space: string;
  score: number;
  similarity: number | null;
  neighbor_fingerprint: string | null;
  embedding: number[] | string;
};

export function createSqlPurposeCache(): PurposeCache {
  return {
    async getExact(key) {
      const rows = await sql<ScoreRow>(
        `select fingerprint, instruction_version, model_id, cache_space, score,
                similarity, neighbor_fingerprint, embedding
         from purpose_scores
         where fingerprint = $1
           and instruction_version = $2
           and model_id = $3
           and cache_space = $4
         limit 1`,
        [key.fingerprint, key.instructionVersion, key.modelId, key.cacheSpace],
      );
      return rows[0] ? toCacheRow(rows[0]) : null;
    },

    async nearest(key, vector) {
      const rows = await sql<ScoreRow>(
        `select fingerprint, instruction_version, model_id, cache_space, score,
                similarity, neighbor_fingerprint, embedding
         from purpose_scores
         where instruction_version = $1
           and model_id = $2
           and cache_space = $3`,
        [key.instructionVersion, key.modelId, key.cacheSpace],
      );
      let best: { row: CacheRow; similarity: number } | null = null;
      for (const raw of rows) {
        if (raw.fingerprint === key.fingerprint) continue;
        const row = toCacheRow(raw);
        const similarity = cacheCosine(vector, row.vector);
        if (!best || similarity > best.similarity) best = { row, similarity };
      }
      return best;
    },

    async insert(rows) {
      for (const row of rows) {
        await sql(
          `insert into purpose_scores (
             fingerprint, instruction_version, model_id, cache_space, score,
             similarity, neighbor_fingerprint, embedding
           ) values ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)
           on conflict (fingerprint, instruction_version, model_id, cache_space)
           do nothing`,
          [
            row.fingerprint,
            row.instructionVersion,
            row.modelId,
            row.cacheSpace,
            row.score,
            row.similarity,
            row.neighborFingerprint,
            JSON.stringify(row.vector),
          ],
        );
      }
    },
  };
}

function toCacheRow(row: ScoreRow): CacheRow {
  const embedding =
    typeof row.embedding === "string"
      ? (JSON.parse(row.embedding) as number[])
      : row.embedding;
  return {
    fingerprint: row.fingerprint,
    instructionVersion: row.instruction_version,
    modelId: row.model_id,
    cacheSpace: row.cache_space,
    score: Number(row.score),
    similarity: row.similarity == null ? null : Number(row.similarity),
    neighborFingerprint: row.neighbor_fingerprint,
    vector: embedding,
  };
}
