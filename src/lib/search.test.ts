import assert from "node:assert/strict";
import test from "node:test";
import { braveFreshness, searchBraveSlice } from "./brave";
import { gdeltQuery, gdeltTime, parseGdeltSeen, searchGdelt } from "./gdelt";
import {
  type SearchHit,
  SearchKeyError,
  SearchProviderError,
  canonicalUrl,
  isXHost,
  kindFor,
  missingSearchKeys,
  parsePublished,
} from "./search";
import { braveSlices, isDue, requireSearchKeys, screenHits, searchDay, searchedToday } from "./sweep";
import { YoutubeQuotaError, searchYoutubePage } from "./youtube";

const NOW = new Date("2026-12-04T18:00:00Z");
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const FAKE_BRAVE = "test-brave-value";
const FAKE_YOUTUBE = "test-youtube-value";

process.env.BRAVE_SEARCH_API_KEY = FAKE_BRAVE;
process.env.YOUTUBE_API_KEY = FAKE_YOUTUBE;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const ago = (ms: number) => new Date(NOW.getTime() - ms);
const isoAgo = (ms: number) => ago(ms).toISOString().slice(0, 19);

test("missing search keys are named and their values are never needed", () => {
  assert.deepEqual(missingSearchKeys({}), ["BRAVE_SEARCH_API_KEY", "YOUTUBE_API_KEY"]);
  assert.deepEqual(missingSearchKeys({ BRAVE_SEARCH_API_KEY: "x" }), ["YOUTUBE_API_KEY"]);
  assert.deepEqual(missingSearchKeys({ BRAVE_SEARCH_API_KEY: "x", YOUTUBE_API_KEY: " " }), ["YOUTUBE_API_KEY"]);
  const error = new SearchKeyError(["BRAVE_SEARCH_API_KEY"]);
  assert.equal(error.message, "Tag search stopped: BRAVE_SEARCH_API_KEY is not set.");
});

test("requireSearchKeys throws before any search when a key is missing", () => {
  const saved = process.env.YOUTUBE_API_KEY;
  delete process.env.YOUTUBE_API_KEY;
  try {
    assert.throws(
      () => requireSearchKeys(),
      (error: unknown) =>
        error instanceof SearchKeyError &&
        error.missing.join() === "YOUTUBE_API_KEY" &&
        !error.message.includes(FAKE_BRAVE),
    );
  } finally {
    process.env.YOUTUBE_API_KEY = saved;
  }
});

test("a daily sweep is one past-day query", () => {
  assert.deepEqual(
    braveSlices(ago(DAY), NOW).map((slice) => slice.freshness),
    ["pd"],
  );
  assert.deepEqual(braveSlices(ago(2 * HOUR), NOW).map((slice) => slice.freshness), ["pd"]);
  const [pd] = braveSlices(ago(DAY), NOW);
  assert.equal(pd!.window.start.getTime(), NOW.getTime() - DAY);
  assert.equal(pd!.window.end.getTime(), NOW.getTime());
});

test("missed days are searched one day per query, oldest first, then the past day", () => {
  const slices = braveSlices(ago(3 * DAY), NOW);
  assert.deepEqual(
    slices.map((slice) => slice.freshness),
    ["2026-12-01to2026-12-01", "2026-12-02to2026-12-02", "2026-12-03to2026-12-03", "pd"],
  );
  assert.equal(slices[0]!.window.start.toISOString(), "2026-12-01T18:00:00.000Z");
  assert.equal(slices[0]!.window.end.toISOString(), "2026-12-01T23:59:59.999Z");
  assert.equal(slices[1]!.window.start.toISOString(), "2026-12-02T00:00:00.000Z");
  assert.equal(slices[2]!.window.end.toISOString(), "2026-12-03T18:00:00.000Z");
});

test("a gap of a few hours narrows the missed day's window to the gap", () => {
  const slices = braveSlices(ago(DAY + 2 * HOUR), NOW);
  assert.deepEqual(slices.map((slice) => slice.freshness), ["2026-12-03to2026-12-03", "pd"]);
  assert.equal(slices[0]!.window.start.toISOString(), "2026-12-03T16:00:00.000Z");
  assert.equal(slices[0]!.window.end.toISOString(), "2026-12-03T18:00:00.000Z");
});

test("a new tag backfills 30 days, one query per day", () => {
  const slices = braveSlices(null, NOW);
  assert.equal(slices.length, 31);
  assert.equal(slices[0]!.freshness, "2026-11-04to2026-11-04");
  assert.equal(slices[0]!.window.start.getTime(), NOW.getTime() - 30 * DAY);
  assert.equal(slices.at(-1)!.freshness, "pd");
  for (const slice of slices.slice(0, -1)) {
    const [from, to] = slice.freshness.split("to");
    assert.equal(from, to);
  }
  assert.equal(braveSlices(ago(60 * DAY), NOW).length, 31);
});

test("opening the hub searches after a day; manual Refresh after the Pacific day turns", () => {
  assert.equal(isDue(null, NOW), true);
  assert.equal(isDue(ago(23 * HOUR), NOW), false);
  assert.equal(isDue(ago(DAY), NOW), true);
  assert.equal(searchDay(NOW), "2026-12-04");
  assert.equal(searchedToday(new Date("2026-12-04T09:00:00Z"), NOW), true);
  assert.equal(searchedToday(new Date("2026-12-04T07:00:00Z"), NOW), false);
  assert.equal(searchedToday(null, NOW), false);
});

test("Brave freshness is an inclusive UTC date range", () => {
  assert.equal(braveFreshness(new Date("2026-11-04T18:00:00Z"), NOW), "2026-11-04to2026-12-04");
});

function bravePages(pages: Array<{ rows: Array<{ age?: string }>; more?: boolean }>, calls: URL[]) {
  return async (input: string, init?: RequestInit): Promise<Response> => {
    const url = new URL(input);
    calls.push(url);
    assert.equal(new Headers(init?.headers).get("x-subscription-token"), FAKE_BRAVE);
    const offset = Number(url.searchParams.get("offset"));
    const page = pages[Math.min(offset, pages.length - 1)]!;
    return json({
      query: page.more === undefined ? {} : { more_results_available: page.more },
      results: page.rows.map((row, index) => ({
        title: `Story ${offset}-${index}`,
        url: `https://news.example/${offset}/${index}`,
        page_age: row.age,
      })),
    });
  };
}

const full = (count: number, age: string) => Array.from({ length: count }, () => ({ age }));
const pdWindow = { start: ago(DAY), end: NOW };

test("Brave fetches the next page only while the last came back full of in-window results", async () => {
  const calls: URL[] = [];
  const result = await searchBraveSlice({
    endpoint: "news",
    provider: "brave-news",
    query: "ai",
    freshness: "pd",
    window: pdWindow,
    maxPages: 10,
    fetchImpl: bravePages(
      [
        { rows: full(50, isoAgo(HOUR)) },
        { rows: full(50, isoAgo(2 * HOUR)) },
        { rows: full(20, isoAgo(3 * HOUR)) },
      ],
      calls,
    ),
  });
  assert.equal(result.pages, 3);
  assert.equal(result.hits.length, 120);
  assert.deepEqual(calls.map((url) => url.searchParams.get("offset")), ["0", "1", "2"]);
  for (const url of calls) assert.equal(url.searchParams.get("freshness"), "pd");
});

test("one out-of-window or undated row on a full page stops the paging", async () => {
  for (const odd of [{ age: isoAgo(3 * DAY) }, {}]) {
    const calls: URL[] = [];
    const result = await searchBraveSlice({
      endpoint: "news",
      provider: "brave-news",
      query: "ai",
      freshness: "pd",
      window: pdWindow,
      maxPages: 10,
      fetchImpl: bravePages([{ rows: [...full(49, isoAgo(HOUR)), odd] }], calls),
    });
    assert.equal(result.pages, 1);
    assert.equal(calls.length, 1);
  }
});

test("Brave paging stops at 10 pages, or when Brave says there are no more", async () => {
  const calls: URL[] = [];
  const capped = await searchBraveSlice({
    endpoint: "web",
    provider: "brave-web",
    query: "ai",
    freshness: "pd",
    window: pdWindow,
    maxPages: 10,
    fetchImpl: async (input) => {
      calls.push(new URL(input));
      return json({
        query: { more_results_available: true },
        web: { results: full(20, isoAgo(HOUR)).map((row, i) => ({ title: `t${i}`, url: `https://w.example/${calls.length}/${i}`, page_age: row.age })) },
      });
    },
  });
  assert.equal(capped.pages, 10);
  assert.equal(calls.length, 10);

  const ended = await searchBraveSlice({
    endpoint: "news",
    provider: "brave-news",
    query: "ai",
    freshness: "pd",
    window: pdWindow,
    maxPages: 10,
    fetchImpl: bravePages([{ rows: full(50, isoAgo(HOUR)), more: false }], []),
  });
  assert.equal(ended.pages, 1);
});

function youtubeBody(count: number, publishedAt: string, nextPageToken?: string) {
  return {
    nextPageToken,
    items: Array.from({ length: count }, (_, index) => ({
      id: { videoId: `vid${index}` },
      snippet: { title: `Video ${index}`, publishedAt, channelTitle: "Chan" },
    })),
  };
}

test("a YouTube page offers a next page only when it came back full of in-window videos", async () => {
  const window = { start: ago(DAY), end: NOW };
  const inside = ago(HOUR).toISOString();
  let seen: URL | null = null;
  const fullPage = await searchYoutubePage({
    query: "ai",
    window,
    fetchImpl: async (input) => {
      seen = new URL(input);
      return json(youtubeBody(50, inside, "NEXT"));
    },
  });
  assert.equal(fullPage.nextPageToken, "NEXT");
  assert.equal(fullPage.hits.length, 50);
  const url = seen as unknown as URL;
  assert.equal(url.searchParams.get("publishedAfter"), window.start.toISOString());
  assert.equal(url.searchParams.get("publishedBefore"), window.end.toISOString());
  assert.equal(url.searchParams.get("key"), FAKE_YOUTUBE);

  const short = await searchYoutubePage({
    query: "ai",
    window,
    fetchImpl: async () => json(youtubeBody(12, inside, "NEXT")),
  });
  assert.equal(short.nextPageToken, null);
});

test("YouTube quota errors are recognized and never carry the key", async () => {
  await assert.rejects(
    searchYoutubePage({
      query: "ai",
      window: { start: ago(DAY), end: NOW },
      fetchImpl: async () => json({ error: { errors: [{ reason: "quotaExceeded" }] } }, 403),
    }),
    (error: unknown) => error instanceof YoutubeQuotaError && !String(error).includes(FAKE_YOUTUBE),
  );
});

test("GDELT queries quote phrases, use the window, and parse articles", async () => {
  assert.equal(gdeltQuery("semantic layer"), '"semantic layer" sourcelang:english');
  assert.equal(gdeltQuery("llm"), "llm sourcelang:english");
  assert.equal(gdeltTime(new Date("2026-12-03T05:06:07Z")), "20261203050607");
  assert.equal(parseGdeltSeen("20261203T154500Z"), "2026-12-03T15:45:00.000Z");
  assert.equal(parseGdeltSeen("bad"), null);

  let seen: URL | null = null;
  const hits = await searchGdelt({
    tag: "semantic layer",
    window: { start: ago(30 * DAY), end: NOW },
    spacingMs: 0,
    fetchImpl: async (input) => {
      seen = new URL(input);
      return json({
        articles: [
          { url: "https://paper.example/a", title: "Semantic layers at scale", seendate: "20261203T154500Z", domain: "paper.example", socialimage: "https://paper.example/a.jpg" },
          { url: "notaurl", title: "skip" },
        ],
      });
    },
  });
  const url = seen as unknown as URL;
  assert.equal(url.searchParams.get("startdatetime"), "20261104180000");
  assert.equal(url.searchParams.get("enddatetime"), "20261204180000");
  assert.equal(url.searchParams.get("maxrecords"), "250");
  assert.equal(hits.length, 1);
  assert.equal(hits[0]!.provider, "gdelt");
  assert.equal(hits[0]!.kind, "news");
  assert.equal(hits[0]!.publisher, "paper.example");
  assert.equal(hits[0]!.published_at, "2026-12-03T15:45:00.000Z");
});

test("GDELT plain-text refusals and throttling become provider errors", async () => {
  const window = { start: ago(DAY), end: NOW };
  await assert.rejects(
    searchGdelt({
      tag: "ai",
      window,
      spacingMs: 0,
      fetchImpl: async () => new Response("The specified phrase is too short. Try again."),
    }),
    (error: unknown) =>
      error instanceof SearchProviderError &&
      error.message === 'GDELT refused "ai": The specified phrase is too short.',
  );
  await assert.rejects(
    searchGdelt({
      tag: "llm",
      window,
      spacingMs: 0,
      fetchImpl: async () => new Response("Please limit requests", { status: 429 }),
    }),
    /GDELT asked to slow down/,
  );
});

test("X/Twitter, vendor changelogs, undated and old results are left out before the gate", () => {
  const hit = (url: string, published_at: string | null, provider: SearchHit["provider"] = "brave-web"): SearchHit => ({
    provider,
    url,
    title: "t",
    summary: "",
    image_url: null,
    published_at,
    publisher: "p",
    kind: "blog",
  });
  const screened = screenHits(
    [
      hit("https://blog.example/a", ago(DAY).toISOString()),
      hit("https://x.com/a/status/1", ago(DAY).toISOString()),
      hit("https://openai.com/changelog/thing", ago(DAY).toISOString()),
      hit("https://undated.example/a", null),
      hit("https://old.example/a", ago(45 * DAY).toISOString()),
      hit("https://www.youtube.com/watch?v=abc", ago(DAY).toISOString(), "brave-video"),
      hit("https://www.youtube.com/watch?v=abc", ago(DAY).toISOString(), "youtube"),
    ],
    NOW,
  );
  assert.deepEqual(
    screened.kept.map((row) => `${row.provider} ${row.url}`),
    ["brave-web https://blog.example/a", "youtube https://www.youtube.com/watch?v=abc"],
  );
  assert.equal(screened.xDropped, 1);
  assert.equal(screened.changelogDropped, 1);
  assert.equal(screened.undated, 1);
});

test("dates without a zone are UTC and missing dates stay missing", () => {
  assert.equal(parsePublished("2026-12-01T10:00:00"), "2026-12-01T10:00:00.000Z");
  assert.equal(parsePublished("2026-12-01T10:00:00+02:00"), "2026-12-01T08:00:00.000Z");
  assert.equal(parsePublished(undefined), null);
  assert.equal(parsePublished("not a date"), null);
});

test("hosts decide the kind, and X/Twitter is recognized", () => {
  assert.equal(kindFor("https://youtu.be/abc", "brave-web"), "youtube");
  assert.equal(kindFor("https://www.linkedin.com/posts/a", "brave-linkedin"), "linkedin");
  assert.equal(kindFor("https://site.example/a", "brave-news"), "news");
  assert.equal(kindFor("https://site.example/a", "gdelt"), "news");
  assert.equal(kindFor("https://site.example/a", "brave-web"), "blog");
  assert.equal(isXHost("https://x.com/a/status/1"), true);
  assert.equal(isXHost("https://mobile.twitter.com/a"), true);
  assert.equal(isXHost("https://example.com/x.com"), false);
  assert.equal(canonicalUrl("https://youtu.be/abc123?t=4"), "https://www.youtube.com/watch?v=abc123");
});
