import assert from "node:assert/strict";
import test from "node:test";

delete process.env.DATABASE_URL;
delete process.env.OPENAI_API_KEY;
process.env.BRAVE_SEARCH_API_KEY = "test-brave-value";
process.env.YOUTUBE_API_KEY = "test-youtube-value";

// db.ts reads DATABASE_URL when it loads, so the modules load after the env is set.
const modules = Promise.all([import("./collect"), import("./db"), import("./store")]).then(
  async (loaded) => {
    await loaded[2].ensureSources();
    return loaded;
  },
);
const sweepTags: typeof import("./collect").sweepTags = async (...args) =>
  (await modules)[0].sweepTags(...args);
const sql: typeof import("./db").sql = async (...args) => (await modules)[1].sql(...args);

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

type Calls = { brave: URL[]; youtube: URL[]; gdelt: URL[] };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

/**
 * A stand-in for Brave, YouTube and GDELT. By default every search returns
 * two results, so no query pages. `fullBrave` returns full in-window pages for
 * past-day queries of that tag; `fullYoutube` returns full pages with a next token.
 */
function fakeSearch(
  now: Date,
  options: { fullBrave?: string; fullYoutube?: boolean; gdeltText?: string } = {},
) {
  const calls: Calls = { brave: [], youtube: [], gdelt: [] };
  const recent = new Date(now.getTime() - HOUR).toISOString().slice(0, 19);
  const fetchImpl = async (input: string): Promise<Response> => {
    const url = new URL(input);
    const q = url.searchParams.get("q") ?? url.searchParams.get("query") ?? "";
    const slug = q.replace(/\W+/g, "-");
    if (url.hostname === "api.search.brave.com") {
      calls.brave.push(url);
      const endpoint = url.pathname.split("/")[3]!;
      const offset = url.searchParams.get("offset");
      const freshness = url.searchParams.get("freshness")!;
      const age = freshness === "pd" ? recent : `${freshness.slice(0, 10)}T12:00:00`;
      const size = endpoint === "web" ? 20 : 50;
      const count = options.fullBrave && q === options.fullBrave && freshness === "pd" ? size : 2;
      const rows = Array.from({ length: count }, (_, index) => ({
        title: `${endpoint} ${q} ${freshness} ${offset} ${index}`,
        url: `https://${endpoint}.example/${slug}/${freshness}/${offset}/${index}`,
        page_age: age,
      }));
      return json(endpoint === "web" ? { query: { more_results_available: true }, web: { results: rows } } : { results: rows });
    }
    if (url.hostname === "www.googleapis.com") {
      calls.youtube.push(url);
      const count = options.fullYoutube ? 50 : 2;
      const page = url.searchParams.get("pageToken") ?? "p0";
      return json({
        nextPageToken: "more",
        items: Array.from({ length: count }, (_, index) => ({
          id: { videoId: `${slug}-${page}-${index}` },
          snippet: { title: `Video ${q} ${index}`, publishedAt: new Date(now.getTime() - HOUR).toISOString(), channelTitle: "Chan" },
        })),
      });
    }
    if (url.hostname === "api.gdeltproject.org") {
      calls.gdelt.push(url);
      if (options.gdeltText) return new Response(options.gdeltText);
      return json({
        articles: [
          { url: `https://gdelt.example/${slug}`, title: `GDELT ${q}`, seendate: "20261203T120000Z", domain: "gdelt.example" },
        ],
      });
    }
    throw new Error(`unexpected request to ${url.hostname}`);
  };
  return { calls, fetchImpl };
}

async function coverage(tag: string): Promise<Record<string, string>> {
  const rows = await sql<{ channel: string; covered_through: string }>(
    `select channel, covered_through from tag_sweeps where tag = $1`,
    [tag],
  );
  return Object.fromEntries(rows.map((row) => [row.channel, new Date(row.covered_through).toISOString()]));
}

const freshnessOf = (calls: URL[]) => calls.map((url) => url.searchParams.get("freshness"));

test("a new tag backfills 30 days per day on Brave and in one GDELT query", async () => {
  const now = new Date("2026-12-04T18:00:00Z");
  const { calls, fetchImpl } = fakeSearch(now);
  const report = await sweepTags(["rust"], { mode: "due", now, fetchImpl, gdeltSpacingMs: 0 });
  assert.equal(report.pending, false);
  assert.equal(calls.brave.length, 4 * 31);
  const web = calls.brave.filter((url) => url.pathname.endsWith("/web/search") && url.searchParams.get("q") === "rust");
  assert.equal(web.length, 31);
  assert.equal(new Set(freshnessOf(web)).size, 31);
  assert.equal(freshnessOf(web).at(-1), "pd");
  assert.equal(calls.youtube.length, 1);
  assert.equal(calls.youtube[0]!.searchParams.get("publishedAfter"), new Date(now.getTime() - 30 * DAY).toISOString());
  assert.equal(calls.gdelt.length, 1);
  assert.equal(calls.gdelt[0]!.searchParams.get("startdatetime"), "20261104180000");
  const covered = await coverage("rust");
  assert.equal(Object.keys(covered).length, 6);
  for (const through of Object.values(covered)) assert.equal(through, now.toISOString());
  assert.match(report.note, /^Searched 1 of 1 tags:/);
  assert.match(report.note, /Brave ran 124 queries \(124 pages, 120 of them for earlier days\), YouTube 1 pages, GDELT 1 queries\./);
  const tagged = await sql<{ n: number }>(`select count(*)::int as n from item_tags where tag = 'rust'`);
  assert.ok(Number(tagged[0]!.n) > 100);
});

test("after a missed day each missed day is its own query; then manual Refresh skips what ran today", async () => {
  const day0 = new Date("2026-12-04T18:00:00Z");
  await sweepTags(["wasm"], { mode: "due", now: day0, fetchImpl: fakeSearch(day0).fetchImpl, gdeltSpacingMs: 0 });

  const day3 = new Date(day0.getTime() + 3 * DAY);
  const later = fakeSearch(day3);
  await sweepTags(["wasm"], { mode: "due", now: day3, fetchImpl: later.fetchImpl, gdeltSpacingMs: 0 });
  const web = later.calls.brave.filter((url) => url.pathname.endsWith("/web/search") && url.searchParams.get("q") === "wasm");
  assert.deepEqual(freshnessOf(web), [
    "2026-12-04to2026-12-04",
    "2026-12-05to2026-12-05",
    "2026-12-06to2026-12-06",
    "pd",
  ]);
  assert.equal(later.calls.gdelt.length, 1);
  assert.equal(later.calls.gdelt[0]!.searchParams.get("startdatetime"), "20261204180000");

  const manual = fakeSearch(day3);
  const report = await sweepTags(["wasm"], {
    mode: "not-today",
    now: new Date(day3.getTime() + 2 * HOUR),
    fetchImpl: manual.fetchImpl,
    gdeltSpacingMs: 0,
  });
  assert.equal(manual.calls.brave.length + manual.calls.youtube.length + manual.calls.gdelt.length, 0);
  assert.equal(report.note, "All 1 tags were already searched today, so they were only re-scored.");
});

test("manual Refresh searches a tag not yet searched today, even inside 24 hours", async () => {
  const evening = new Date("2026-12-04T06:00:00Z");
  await sweepTags(["zig"], { mode: "due", now: evening, fetchImpl: fakeSearch(evening).fetchImpl, gdeltSpacingMs: 0 });
  const nextMorning = new Date("2026-12-04T17:00:00Z");
  const opened = fakeSearch(nextMorning);
  const open = await sweepTags(["zig"], { mode: "due", now: nextMorning, fetchImpl: opened.fetchImpl, gdeltSpacingMs: 0 });
  assert.equal(opened.calls.brave.length, 0);
  assert.equal(open.note, "All 1 tags were searched in the last day.");
  const manual = fakeSearch(nextMorning);
  await sweepTags(["zig"], { mode: "not-today", now: nextMorning, fetchImpl: manual.fetchImpl, gdeltSpacingMs: 0 });
  assert.deepEqual(freshnessOf(manual.calls.brave), ["pd", "pd", "pd", "pd"]);
});

test("a tag with a busy day pages until a page is not full, up to 10", async () => {
  const now = new Date("2026-12-05T18:00:00Z");
  const first = fakeSearch(now);
  await sweepTags(["busy"], { mode: "due", now: new Date(now.getTime() - DAY), fetchImpl: first.fetchImpl, gdeltSpacingMs: 0 });
  const { calls, fetchImpl } = fakeSearch(now, { fullBrave: "busy" });
  await sweepTags(["busy"], { mode: "due", now, fetchImpl, gdeltSpacingMs: 0 });
  const news = calls.brave.filter((url) => url.pathname.endsWith("/news/search"));
  assert.deepEqual(news.map((url) => url.searchParams.get("offset")), ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"]);
  const linkedin = calls.brave.filter((url) => url.searchParams.get("q") === "busy site:linkedin.com/posts");
  assert.equal(linkedin.length, 1);
});

test("YouTube spreads the daily quota across tags and names the tags it cut short", async () => {
  const now = new Date("2026-12-10T18:00:00Z");
  await sql(`insert into youtube_quota (day, searches) values ('2026-12-10', 96)`);
  const { calls, fetchImpl } = fakeSearch(now, { fullYoutube: true });
  const report = await sweepTags(["yt-a", "yt-b", "yt-c"], { mode: "due", now, fetchImpl, gdeltSpacingMs: 0 });
  assert.deepEqual(
    calls.youtube.map((url) => `${url.searchParams.get("q")} ${url.searchParams.get("pageToken") ?? "first"}`),
    ["yt-a first", "yt-b first", "yt-c first", "yt-a more"],
  );
  const used = await sql<{ searches: number }>(`select searches from youtube_quota where day = '2026-12-10'`);
  assert.equal(Number(used[0]!.searches), 100);
  assert.match(report.note, /YouTube's daily search quota cut short: yt-a, yt-b, yt-c\./);
  assert.equal((await coverage("yt-a")).youtube, now.toISOString());

  const more = fakeSearch(now, { fullYoutube: true });
  const again = await sweepTags(["yt-d"], { mode: "due", now, fetchImpl: more.fetchImpl, gdeltSpacingMs: 0 });
  assert.equal(more.calls.youtube.length, 0);
  assert.match(again.note, /cut short: yt-d\./);
  assert.equal((await coverage("yt-d")).youtube, undefined);
});

test("the time budget stops new searches and leaves them for the next refresh", async () => {
  const now = new Date("2026-12-11T18:00:00Z");
  const { calls, fetchImpl } = fakeSearch(now);
  const report = await sweepTags(["slow"], { mode: "due", now, fetchImpl, budgetMs: -1, gdeltSpacingMs: 0 });
  assert.equal(calls.brave.length + calls.youtube.length + calls.gdelt.length, 0);
  assert.equal(report.pending, true);
  assert.match(report.note, /The time limit stopped searches for slow; they continue on the next refresh\./);
  assert.deepEqual(await coverage("slow"), {});
});

test("a GDELT refusal retries only GDELT; the other channels move on", async () => {
  const now = new Date("2026-12-12T18:00:00Z");
  const { fetchImpl } = fakeSearch(now, { gdeltText: "The specified phrase is too short." });
  const report = await sweepTags(["go"], { mode: "due", now, fetchImpl, gdeltSpacingMs: 0 });
  assert.match(report.note, /GDELT refused "go": The specified phrase is too short\. Those searches run again on the next refresh\./);
  const covered = await coverage("go");
  assert.equal(covered.gdelt, undefined);
  assert.equal(covered["brave-web"], now.toISOString());
  assert.equal(covered.youtube, now.toISOString());
});

test("a missing key stops before any search", async () => {
  const saved = process.env.BRAVE_SEARCH_API_KEY;
  delete process.env.BRAVE_SEARCH_API_KEY;
  const now = new Date("2026-12-13T18:00:00Z");
  const { calls, fetchImpl } = fakeSearch(now);
  try {
    await assert.rejects(
      sweepTags(["nokey"], { mode: "due", now, fetchImpl, gdeltSpacingMs: 0 }),
      (error: unknown) =>
        error instanceof Error &&
        error.name === "SearchKeyError" &&
        error.message === "Tag search stopped: BRAVE_SEARCH_API_KEY is not set.",
    );
  } finally {
    process.env.BRAVE_SEARCH_API_KEY = saved;
  }
  assert.equal(calls.brave.length + calls.youtube.length + calls.gdelt.length, 0);
});
