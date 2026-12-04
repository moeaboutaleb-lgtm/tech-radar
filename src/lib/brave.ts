import {
  type FetchLike,
  type SearchHit,
  type SearchProvider,
  SearchProviderError,
  canonicalUrl,
  hostOf,
  inWindow,
  kindFor,
  parsePublished,
  readSearchKey,
  type TimeWindow,
  utcDate,
} from "./search";
import { httpUrl, plainText } from "./text";

const BASE = "https://api.search.brave.com/res/v1";
const MAX_PAGES = 10;
const MAX_ATTEMPTS = 3;

export type BraveEndpoint = "web" | "news" | "videos";

const PAGE_SIZE: Record<BraveEndpoint, number> = { web: 20, news: 50, videos: 50 };

type BraveRow = {
  title?: string;
  url?: string;
  description?: string;
  page_age?: string;
  profile?: { name?: string };
  meta_url?: { hostname?: string };
  thumbnail?: { src?: string; original?: string };
  video?: { creator?: string; publisher?: string; author?: { name?: string } };
};

type BraveBody = {
  query?: { more_results_available?: boolean };
  results?: BraveRow[];
  web?: { results?: BraveRow[] };
};

/** Brave's custom freshness range, inclusive UTC dates. */
export function braveFreshness(start: Date, end: Date): string {
  return `${utcDate(start)}to${utcDate(end)}`;
}

export type BraveSliceResult = { hits: SearchHit[]; pages: number };

/**
 * One Brave query over one day. Page 1 is always fetched. The next page is
 * fetched only while the previous page came back full, every row a dated
 * result inside `window`, and Brave reports more results, up to `maxPages`.
 */
export async function searchBraveSlice(args: {
  endpoint: BraveEndpoint;
  provider: SearchProvider;
  query: string;
  freshness: string;
  window: TimeWindow;
  maxPages: number;
  fetchImpl?: FetchLike;
}): Promise<BraveSliceResult> {
  const maxPages = Math.min(Math.max(1, Math.floor(args.maxPages)), MAX_PAGES);
  const key = readSearchKey("BRAVE_SEARCH_API_KEY");
  const fetchImpl = args.fetchImpl ?? fetch;
  const pageSize = PAGE_SIZE[args.endpoint];
  const hits: SearchHit[] = [];
  let pages = 0;
  for (let offset = 0; offset < maxPages; offset += 1) {
    const url = new URL(`${BASE}/${args.endpoint}/search`);
    url.searchParams.set("q", args.query);
    url.searchParams.set("count", String(pageSize));
    url.searchParams.set("offset", String(offset));
    url.searchParams.set("freshness", args.freshness);
    url.searchParams.set("spellcheck", "false");
    if (args.endpoint === "web") url.searchParams.set("result_filter", "web");
    const body = await braveGet(fetchImpl, url.toString(), key, args.endpoint);
    pages += 1;
    const rows = (args.endpoint === "web" ? body.web?.results : body.results) ?? [];
    let inWindowRows = 0;
    for (const row of rows) {
      const hit = toHit(row, args.provider);
      if (!hit) continue;
      hits.push(hit);
      if (inWindow(hit.published_at, args.window)) inWindowRows += 1;
    }
    const full = rows.length >= pageSize && inWindowRows === rows.length;
    if (!full || body.query?.more_results_available === false) break;
  }
  return { hits, pages };
}

async function braveGet(
  fetchImpl: FetchLike,
  url: string,
  key: string,
  endpoint: BraveEndpoint,
): Promise<BraveBody> {
  let status = 0;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    let response: Response;
    try {
      response = await fetchImpl(url, {
        headers: { accept: "application/json", "x-subscription-token": key },
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new SearchProviderError(`Brave ${endpoint} search could not be reached.`);
    }
    if (response.ok) {
      try {
        return (await response.json()) as BraveBody;
      } catch {
        throw new SearchProviderError(`Brave ${endpoint} search returned malformed JSON.`);
      }
    }
    status = response.status;
    if (status !== 429) break;
    const retryAfter = Number(response.headers.get("retry-after"));
    const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1000 * 2 ** attempt;
    await new Promise((resolve) => setTimeout(resolve, Math.min(waitMs, 10_000)));
  }
  throw new SearchProviderError(`Brave ${endpoint} search returned HTTP ${status}.`);
}

function toHit(row: BraveRow, provider: SearchProvider): SearchHit | null {
  const raw = httpUrl(row.url ?? "");
  const title = plainText(row.title ?? "");
  if (!raw || !title) return null;
  const url = canonicalUrl(raw);
  const host = row.meta_url?.hostname?.replace(/^www\./, "") || hostOf(url);
  const publisher =
    plainText(
      row.video?.author?.name || row.video?.creator || row.profile?.name || row.video?.publisher || "",
    ) || host;
  return {
    provider,
    url,
    title,
    summary: plainText(row.description ?? "").slice(0, 500),
    image_url: httpUrl(row.thumbnail?.src ?? "") ?? httpUrl(row.thumbnail?.original ?? ""),
    published_at: parsePublished(row.page_age),
    publisher,
    kind: kindFor(url, provider),
  };
}
