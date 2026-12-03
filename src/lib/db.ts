import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
let pool: pg.Pool | undefined;
let local: Promise<PGlite> | undefined;

/**
 * Hosted Postgres URLs often include sslmode=require. In pg 8.x that mode is
 * treated as verify-full and rejects the platform cert. Strip sslmode and set
 * TLS explicitly so runtime queries match migrate behavior.
 */
function poolConfig(connectionString: string): pg.PoolConfig {
  let useSsl = false;
  let cleaned = connectionString;
  try {
    const parsed = new URL(connectionString);
    const mode = (parsed.searchParams.get("sslmode") || "").toLowerCase();
    if (mode === "disable") {
      useSsl = false;
    } else if (
      mode === "require" ||
      mode === "prefer" ||
      mode === "verify-ca" ||
      mode === "verify-full" ||
      mode === "no-verify"
    ) {
      useSsl = true;
    } else {
      const host = parsed.hostname;
      useSsl = Boolean(host) && host !== "localhost" && host !== "127.0.0.1";
    }
    parsed.searchParams.delete("sslmode");
    parsed.searchParams.delete("uselibpqcompat");
    parsed.searchParams.delete("ssl");
    cleaned = parsed.toString();
  } catch {
    useSsl = false;
  }
  return {
    connectionString: cleaned,
    max: 5,
    ssl: useSsl ? { rejectUnauthorized: false } : undefined,
  };
}

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  if (databaseUrl !== "") {
    pool ??= new pg.Pool(poolConfig(databaseUrl));
    return (await pool.query(text, params)).rows as T[];
  }
  local ??= startLocal().catch((error: unknown) => {
    local = undefined;
    throw error;
  });
  return (await (await local).query<T>(text, params)).rows;
}

async function startLocal(): Promise<PGlite> {
  const db = new PGlite();
  const files = (await readdir("migrations").catch(() => []))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    await db.exec(await readFile(`migrations/${file}`, "utf8"));
  }
  return db;
}
