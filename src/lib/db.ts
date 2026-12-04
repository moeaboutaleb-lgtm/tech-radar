import { readdir, readFile } from "node:fs/promises";
import pg from "pg";

type LocalDb = {
  exec(query: string): Promise<unknown>;
  query<T>(query: string, params?: unknown[]): Promise<{ rows: T[] }>;
};

// Loaded only when DATABASE_URL is unset. A static import is evaluated while
// `next build` collects page data, and a failure there exits the build.
async function openLocalDb(): Promise<LocalDb> {
  const specifier = "@electric-sql/pglite";
  const { PGlite } = (await import(
    /* webpackIgnore: true */
    /* turbopackIgnore: true */
    specifier
  )) as typeof import("@electric-sql/pglite");
  return new PGlite();
}

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
let pool: pg.Pool | undefined;
let local: Promise<LocalDb> | undefined;
let migrated: Promise<void> | undefined;

const globalForDb = globalThis as typeof globalThis & {
  __techRadarLocal?: Promise<LocalDb>;
  __techRadarPool?: pg.Pool;
};

/**
 * Hosted Postgres URLs often include sslmode=require. In pg 8.x that mode is
 * treated as verify-full and rejects the platform cert. Strip sslmode and set
 * TLS explicitly so runtime queries work on publish.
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
    // Unparseable URLs still need TLS on the hosted platform.
    useSsl = !/localhost|127\.0\.0\.1/i.test(connectionString);
    cleaned = connectionString;
  }
  return {
    connectionString: cleaned,
    max: 5,
    ssl: useSsl ? { rejectUnauthorized: false } : undefined,
  };
}

async function migratePostgres(db: pg.Pool): Promise<void> {
  const files = (await readdir("migrations").catch(() => []))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  if (files.length === 0) return;

  const client = await db.connect();
  let locked = false;
  try {
    await client.query("set lock_timeout = '60s'");
    try {
      await client.query("select pg_advisory_lock(7272741)");
      locked = true;
    } catch {
      // Transaction poolers may refuse session advisory locks; continue.
    }
    await client.query(
      "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
    );
    const done = new Set(
      (await client.query("select name from schema_migrations")).rows.map(
        (r: { name: string }) => r.name,
      ),
    );
    for (const file of files.filter((f) => !done.has(f))) {
      await client.query("begin");
      try {
        await client.query(await readFile(`migrations/${file}`, "utf8"));
        await client.query("insert into schema_migrations (name) values ($1)", [
          file,
        ]);
        await client.query("commit");
      } catch (error) {
        await client.query("rollback");
        throw error;
      }
    }
  } finally {
    if (locked) {
      try {
        await client.query("select pg_advisory_unlock(7272741)");
      } catch {
        // ignore unlock failures
      }
    }
    client.release();
  }
}

function ensureMigrated(db: pg.Pool): Promise<void> {
  migrated ??= migratePostgres(db).catch((error: unknown) => {
    migrated = undefined;
    throw error;
  });
  return migrated;
}

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  if (databaseUrl !== "") {
    pool ??= globalForDb.__techRadarPool ??= new pg.Pool(poolConfig(databaseUrl));
    await ensureMigrated(pool);
    return (await pool.query(text, params)).rows as T[];
  }
  if (!globalForDb.__techRadarLocal) {
    globalForDb.__techRadarLocal = startLocal().catch((error: unknown) => {
      globalForDb.__techRadarLocal = undefined;
      throw error;
    });
  }
  local = globalForDb.__techRadarLocal;
  return (await (await local).query<T>(text, params)).rows;
}

async function startLocal(): Promise<LocalDb> {
  const db = await openLocalDb();
  const files = (await readdir("migrations").catch(() => []))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    await db.exec(await readFile(`migrations/${file}`, "utf8"));
  }
  return db;
}
