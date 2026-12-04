import assert from "node:assert/strict";
import test from "node:test";
import { braveFreshness } from "./brave";
import {
  SearchKeyError,
  canonicalUrl,
  isXHost,
  kindFor,
  missingSearchKeys,
  parsePublished,
} from "./search";
import { isSweepDue, requireSearchKeys, sweepTag, sweepWindow } from "./sweep";

const NOW = new Date("2026-12-04T18:00:00Z");
const DAY = 86_400_000;
const FAKE_BRAVE = "test-brave-value";
const FAKE_YOUTUBE = "test-youtube-value";

function withKeys<T>(keys: Record<string, string | undefined>, run: () => Promise<T>): Promise<T> {
  const previous = {
    BRAVE_SEARCH_API_KEY: process.env.BRAVE_SEARCH_API_KEY,
    YOUTUBE_API_KEY: process.env.YOUTUBE_API_KEY,
  };
  for (const [name, value] of Object.entries(keys)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  return run().finally(() => {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const iso = (daysAgo: number) => new Date(NOW.getTime() - daysAgo * DAY).toISOString().slice(0, 19);

function fakeSearch(calls: string[], options: { failNews?: boolean } = {}) {
  return async (input: string, init?: RequestInit): Promise<Response> => {
    calls.push(input);
    const url = new URL(input);
    if (url.hostname === "api.search.brave.com") {
      assert.equal(new Headers(init?.headers).get("x-subscription-token"), FAKE_BRAVE);
      const q = url.searchParams.get("q") ?? "";
      if (url.pathname.endsWith("/web/search") && q.includes("site:linkedin.com/posts")) {
        return json({
          query: { more_results_available: false },
          web: {
            results: [
              {
                title: "How we ship context packs",
                url: "https://www.linkedin.com/posts/someone_context-packs-activity-1",
                description: "A <strong>context engineering</strong> writeup.",
                page_age: iso(2),
                profile: { name: "LinkedIn" },
              },
            ],
          },
        });
      }
      if (url.pathname.endsWith("/web/search")) {
        return json({
          query: { more_results_available: true },
          web: {
            results: [
              { title: "A blog post", url: "https://blog.example.org/post", description: "Method &amp; results", page_age: iso(3), profile: { name: "Example Blog" } },
              { title: "On X", url: "https://x.com/someone/status/1", page_age: iso(1) },
              { title: "Undated", url: "https://undated.example.org/a" },
              { title: "Changelog", url: "https://openai.com/changelog/thing", page_age: iso(1) },
              { title: "Too old", url: "https://old.example.org/a", page_age: iso(45) },
            ],
          },
        });
      }
      if (url.pathname.endsWith("/news/search")) {
        if (options.failNews) return json({}, 500);
        return json({
          results: [
            { title: "News story", url: "https://news.example.net/story", page_age: iso(5), meta_url: { hostname: "news.example.net" } },
          ],
        });
      }
      if (url.pathname.endsWith("/videos/search")) {
        return json({
          results: [
            {
              title: "Video from Brave",
              url: "https://www.youtube.com/watch?v=abc123&t=30",
              page_age: iso(4),
              video: { creator: "Some Channel" },
              thumbnail: { src: "https://imgs.search.brave.com/thumb.jpg" },
            },
          ],
        });
      }
    }
    if (url.hostname === "www.googleapis.com") {
      assert.equal(url.searchParams.get("key"), FAKE_YOUTUBE);
      return json({
        items: [
          {
            id: { videoId: "abc123" },
            snippet: {
              title: "Video from YouTube",
              description: "Talk",
              publishedAt: new Date(NOW.getTime() - 4 * DAY).toISOString(),
              channelTitle: "Some Channel",
              thumbnails: { high: { url: "https://i.ytimg.com/vi/abc123/hqdefault.jpg" } },
            },
          },
        ],
      });
    }
    throw new Error(`unexpected request ${url.hostname}`);
  };
}

test("missing search keys are named and their values are never needed", () => {
  assert.deepEqual(missingSearchKeys({}), ["BRAVE_SEARCH_API_KEY", "YOUTUBE_API_KEY"]);
  assert.deepEqual(missingSearchKeys({ BRAVE_SEARCH_API_KEY: "x" }), ["YOUTUBE_API_KEY"]);
  assert.deepEqual(missingSearchKeys({ BRAVE_SEARCH_API_KEY: "x", YOUTUBE_API_KEY: " " }), ["YOUTUBE_API_KEY"]);
  const error = new SearchKeyError(["BRAVE_SEARCH_API_KEY"]);
  assert.equal(error.message, "Tag search stopped: BRAVE_SEARCH_API_KEY is not set.");
});

test("requireSearchKeys throws before any search when a key is missing", async () => {
  await withKeys({ BRAVE_SEARCH_API_KEY: FAKE_BRAVE, YOUTUBE_API_KEY: undefined }, async () => {
    assert.throws(
      () => requireSearchKeys(),
      (error: unknown) =>
        error instanceof SearchKeyError &&
        error.missing.join() === "YOUTUBE_API_KEY" &&
        !error.message.includes(FAKE_BRAVE),
    );
  });
});

test("a new tag gets the 30-day backfill and a daily sweep reaches one day back", () => {
  const fresh = sweepWindow(null, NOW);
  assert.equal(NOW.getTime() - fresh.start.getTime(), 30 * DAY);
  const daily = sweepWindow(new Date(NOW.getTime() - DAY), NOW);
  assert.equal(NOW.getTime() - daily.start.getTime(), 2 * DAY);
  const lapsed = sweepWindow(new Date(NOW.getTime() - 40 * DAY), NOW);
  assert.equal(NOW.getTime() - lapsed.start.getTime(), 30 * DAY);
  assert.equal(isSweepDue(null, NOW), true);
  assert.equal(isSweepDue(new Date(NOW.getTime() - 2 * 3_600_000), NOW), false);
  assert.equal(isSweepDue(new Date(NOW.getTime() - DAY), NOW), true);
});

test("Brave freshness is an inclusive UTC date range", () => {
  assert.equal(
    braveFreshness(new Date("2026-11-04T18:00:00Z"), NOW),
    "2026-11-04to2026-12-04",
  );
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
  assert.equal(kindFor("https://site.example/a", "brave-web"), "blog");
  assert.equal(isXHost("https://x.com/a/status/1"), true);
  assert.equal(isXHost("https://mobile.twitter.com/a"), true);
  assert.equal(isXHost("https://example.com/x.com"), false);
  assert.equal(canonicalUrl("https://youtu.be/abc123?t=4"), "https://www.youtube.com/watch?v=abc123");
});

test("one tag sweep searches every provider and keeps only the window", async () => {
  await withKeys({ BRAVE_SEARCH_API_KEY: FAKE_BRAVE, YOUTUBE_API_KEY: FAKE_YOUTUBE }, async () => {
    const calls: string[] = [];
    const sweep = await sweepTag("context engineering", sweepWindow(null, NOW), {
      now: NOW,
      fetchImpl: fakeSearch(calls),
    });
    const brave = calls.map((call) => new URL(call)).filter((url) => url.hostname === "api.search.brave.com");
    assert.equal(brave.length, 4);
    for (const url of brave) assert.equal(url.searchParams.get("freshness"), "2026-11-04to2026-12-04");
    assert.ok(brave.some((url) => url.searchParams.get("q") === "context engineering site:linkedin.com/posts"));
    const youtube = calls.map((call) => new URL(call)).find((url) => url.hostname === "www.googleapis.com");
    assert.equal(youtube?.searchParams.get("publishedAfter"), new Date(NOW.getTime() - 30 * DAY).toISOString());

    assert.deepEqual(sweep.errors, []);
    assert.equal(sweep.undated, 1);
    assert.equal(sweep.xDropped, 1);
    assert.equal(sweep.changelogDropped, 1);
    const byUrl = new Map(sweep.hits.map((hit) => [hit.url, hit]));
    assert.equal(byUrl.has("https://old.example.org/a"), false);
    assert.equal(byUrl.get("https://blog.example.org/post")?.summary, "Method & results");
    assert.equal(byUrl.get("https://blog.example.org/post")?.publisher, "Example Blog");
    assert.equal(byUrl.get("https://news.example.net/story")?.kind, "news");
    const linkedin = byUrl.get("https://www.linkedin.com/posts/someone_context-packs-activity-1");
    assert.equal(linkedin?.kind, "linkedin");
    assert.equal(linkedin?.provider, "brave-linkedin");
    const video = byUrl.get("https://www.youtube.com/watch?v=abc123");
    assert.equal(video?.provider, "youtube");
    assert.equal(video?.kind, "youtube");
    assert.equal(sweep.hits.length, 4);
  });
});

test("a provider error is reported without the key and other providers still count", async () => {
  await withKeys({ BRAVE_SEARCH_API_KEY: FAKE_BRAVE, YOUTUBE_API_KEY: FAKE_YOUTUBE }, async () => {
    const sweep = await sweepTag("llm", sweepWindow(null, NOW), {
      now: NOW,
      fetchImpl: fakeSearch([], { failNews: true }),
    });
    assert.deepEqual(sweep.errors, ["Brave news search returned HTTP 500."]);
    assert.ok(sweep.hits.length > 0);
    assert.equal(sweep.errors.join(" ").includes(FAKE_BRAVE), false);
  });
});
