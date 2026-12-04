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

function scopeOf(key: { instructionVersion: string; modelId: string; cacheSpace: string }): string {
  return `${key.instructionVersion}|${key.modelId}|${key.cacheSpace}`;
}

/** One cache per refresh. Near-copy lookups read the scored rows once, on the first miss. */
export function createSqlPurposeCache(): PurposeCache {
  const scoped = new Map<string, Promise<CacheRow[]>>();

  function rowsIn(key: { instructionVersion: string; modelId: string; cacheSpace: string }) {
    const scope = scopeOf(key);
    let rows = scoped.get(scope);
    if (!rows) {
      rows = sql<ScoreRow>(
        `select fingerprint, instruction_version, model_id, cache_space, score,
                similarity, neighbor_fingerprint, embedding
         from purpose_scores
         where instruction_version = $1
           and model_id = $2
           and cache_space = $3`,
        [key.instructionVersion, key.modelId, key.cacheSpace],
      ).then((found) => found.map(toCacheRow));
      rows.catch(() => scoped.delete(scope));
      scoped.set(scope, rows);
    }
    return rows;
  }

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
      const rows = await rowsIn(key);
      let best: { row: CacheRow; similarity: number } | null = null;
      for (const row of rows) {
        if (row.fingerprint === key.fingerprint) continue;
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
        const loaded = scoped.get(scopeOf(row));
        if (loaded) {
          const rows = await loaded;
          if (!rows.some((current) => current.fingerprint === row.fingerprint)) rows.push(row);
        }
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
