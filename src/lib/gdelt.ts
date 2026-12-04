import { GDELT_MAX_RECORDS, GDELT_SOURCE_LANG, GDELT_SPACING_MS } from "./search-config";
import {
  type FetchLike,
  type SearchHit,
  SearchProviderError,
  type TimeWindow,
  hostOf,
} from "./search";
import { httpUrl, plainText } from "./text";

const ENDPOINT = "https://api.gdeltproject.org/api/v2/doc/doc";

type GdeltBody = {
  articles?: Array<{
    url?: string;
    title?: string;
    seendate?: string;
    socialimage?: string;
    domain?: string;
  }>;
};

let lastRequestAt = 0;
let queue: Promise<unknown> = Promise.resolve();

/** GDELT allows one request every 5 seconds from a caller, so requests wait their turn. */
function spaced<T>(run: () => Promise<T>, spacingMs: number): Promise<T> {
  const next = queue.then(async () => {
    const wait = lastRequestAt + spacingMs - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    lastRequestAt = Date.now();
    return run();
  });
  queue = next.catch(() => undefined);
  return next;
}

/** GDELT time stamps: 20261203T154500Z, or 20261203154500 in queries. */
export function gdeltTime(date: Date): string {
  return date.toISOString().replace(/[-:T]/g, "").slice(0, 14);
}

export function parseGdeltSeen(value: string | undefined): string | null {
  const match = value?.match(/^(\d{4})(\d{2})(\d{2})T?(\d{2})(\d{2})(\d{2})Z?$/);
  if (!match) return null;
  const [, y, mo, d, h, mi, s] = match;
  const date = new Date(`${y}-${mo}-${d}T${h}:${mi}:${s}Z`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function gdeltQuery(tag: string): string {
  const term = /\s/.test(tag) ? `"${tag.replace(/"/g, "")}"` : tag;
  return GDELT_SOURCE_LANG ? `${term} sourcelang:${GDELT_SOURCE_LANG}` : term;
}

/**
 * One GDELT DOC 2.0 article search over `window`: the newest 250 news
 * articles. Free and keyless. GDELT answers errors as plain text.
 */
export async function searchGdelt(args: {
  tag: string;
  window: TimeWindow;
  fetchImpl?: FetchLike;
  spacingMs?: number;
}): Promise<SearchHit[]> {
  const fetchImpl = args.fetchImpl ?? fetch;
  const url = new URL(ENDPOINT);
  url.searchParams.set("query", gdeltQuery(args.tag));
  url.searchParams.set("mode", "ArtList");
  url.searchParams.set("format", "json");
  url.searchParams.set("sort", "DateDesc");
  url.searchParams.set("maxrecords", String(GDELT_MAX_RECORDS));
  url.searchParams.set("startdatetime", gdeltTime(args.window.start));
  url.searchParams.set("enddatetime", gdeltTime(args.window.end));

  const text = await spaced(async () => {
    let response: Response;
    try {
      response = await fetchImpl(url.toString(), {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      throw new SearchProviderError("GDELT could not be reached.");
    }
    if (response.status === 429) {
      throw new SearchProviderError("GDELT asked to slow down (HTTP 429).");
    }
    if (!response.ok) {
      throw new SearchProviderError(`GDELT returned HTTP ${response.status}.`);
    }
    return response.text();
  }, args.spacingMs ?? GDELT_SPACING_MS);

  let body: GdeltBody;
  try {
    body = JSON.parse(text) as GdeltBody;
  } catch {
    const reason = plainText(text).split(/(?<=\.)\s/)[0]?.slice(0, 120) || "an unreadable answer";
    throw new SearchProviderError(`GDELT refused "${args.tag}": ${reason}`);
  }

  const hits: SearchHit[] = [];
  for (const article of body.articles ?? []) {
    const link = httpUrl(article.url ?? "");
    const title = plainText(article.title ?? "");
    if (!link || !title) continue;
    hits.push({
      provider: "gdelt",
      url: link,
      title,
      summary: "",
      image_url: httpUrl(article.socialimage ?? ""),
      published_at: parseGdeltSeen(article.seendate),
      publisher: plainText(article.domain ?? "") || hostOf(link),
      kind: "news",
    });
  }
  return hits;
}
