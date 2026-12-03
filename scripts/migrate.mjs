import { readdir, readFile } from "node:fs/promises";
import pg from "pg";

const url = process.env.DATABASE_URL?.trim() ?? "";
const files = (await readdir("migrations").catch(() => []))
  .filter((f) => f.endsWith(".sql"))
  .sort();
if (url === "" || files.length === 0) {
  console.log("migrate: nothing to do");
  process.exit(0);
}

// The session lock needs a direct connection: DATABASE_URL may go through a
// transaction pooler, which would keep the lock after this script exits.
const connectionString = process.env.DATABASE_URL_UNPOOLED?.trim() || url;

/**
 * Hosted Postgres URLs often include sslmode=require. In pg 8.x that mode is
 * treated as verify-full and rejects the platform cert, which makes
 * `npm run build` fail in migrate. Strip sslmode and set TLS explicitly.
 */
function clientConfig(connectionString) {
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
    ssl: useSsl ? { rejectUnauthorized: false } : undefined,
  };
}

const client = new pg.Client(clientConfig(connectionString));
await client.connect();
try {
  await client.query("set lock_timeout = '60s'");
  await client.query("select pg_advisory_lock(7272741)");
  await client.query(
    "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
  );
  const done = new Set(
    (await client.query("select name from schema_migrations")).rows.map(
      (r) => r.name,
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
      console.log(`migrate: applied ${file}`);
    } catch (error) {
      await client.query("rollback");
      throw error;
    }
  }
} finally {
  await client.end();
}
