import { centsFromDollars } from "./money";
import { pacificDate, spendWindow, type SpendWindow } from "./window";

export type SpendPart = {
  name: string;
  meta: string;
  cents: number | null;
};

export type SpendReading = {
  cents: number | null;
  partial: boolean;
  note: string;
  parts: SpendPart[];
  days: number[] | null;
};

export type DeskSpend = {
  from: string;
  to: string;
  dayLabels: string[];
  cursor: SpendReading;
  api: SpendReading;
};

type ProviderReport =
  | { state: "reported"; centsByDay: Record<string, number>; note: string }
  | { state: "unavailable"; note: string };

const cache = new Map<string, { at: number; value: DeskSpend }>();

/** Cursor team usage key. The host reserves the CURSOR_ prefix, so the published name is TEAM_USAGE_KEY. */
export function teamUsageKey(): string {
  return process.env.TEAM_USAGE_KEY?.trim() || process.env.CURSOR_API_KEY?.trim() || "";
}
const CACHE_MS = 5 * 60 * 1000;

export function clearSpendCache(): void {
  cache.clear();
}

function eventInstant(at: string): Date {
  if (/^\d+$/.test(at)) return new Date(Number(at));
  return new Date(at);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function zeroFill(days: string[], raw: Record<string, number>): Record<string, number> {
  const filled: Record<string, number> = {};
  for (const day of days) filled[day] = raw[day] ?? 0;
  return filled;
}

function sumDays(days: Record<string, number>): number {
  return Object.values(days).reduce((total, cents) => total + cents, 0);
}

export function cursorReading(args: {
  events: Array<{
    at: string;
    chargedCents: number;
    chargeable: boolean;
    headless: boolean;
  }>;
  days: string[];
  truncated: boolean;
}): SpendReading {
  const raw: Record<string, number> = {};
  let charged = 0;
  let included = 0;
  let headlessCents = 0;
  let headlessCount = 0;
  const allowed = new Set(args.days);
  for (const event of args.events) {
    const when = eventInstant(event.at);
    if (Number.isNaN(when.getTime())) continue;
    const day = pacificDate(when);
    if (!allowed.has(day)) continue;
    if (!Number.isFinite(event.chargedCents)) continue;
    charged += event.chargedCents;
    raw[day] = (raw[day] ?? 0) + event.chargedCents;
    if (!event.chargeable) included += 1;
    if (event.headless) {
      headlessCount += 1;
      headlessCents += event.chargedCents;
    }
  }
  const days = zeroFill(args.days, raw);
  const cents = Math.round(charged);
  const headless = Math.round(headlessCents);
  const note = args.truncated
    ? "Partial. Cursor returned more usage than this desk reads in one pass. Seat fees are not in this feed."
    : cents === 0
      ? "No Cursor charges in this window. Seat fees are not in this feed."
      : "What Cursor billed for the product. Model names stay off this reading. Seat fees are not in this feed.";
  return {
    cents,
    partial: args.truncated,
    note,
    days: args.days.map((day) => Math.round(days[day] ?? 0)),
    parts: [
      {
        name: "Charged usage",
        cents,
        meta: "On-demand and other billed Cursor usage",
      },
      {
        name: "Included",
        cents: null,
        meta:
          included === 0
            ? "No included events in this window"
            : `${included} events with no charge`,
      },
      {
        name: "Cloud agents",
        cents: headless,
        meta:
          headlessCount === 0
            ? "No headless events in this window"
            : `${headlessCount} headless events, already inside the charged total`,
      },
    ],
  };
}

export function parseCursorPage(body: unknown): {
  events: Array<{
    at: string;
    chargedCents: number;
    chargeable: boolean;
    headless: boolean;
  }>;
  hasNext: boolean;
} | null {
  if (!isRecord(body) || !Array.isArray(body.usageEvents)) return null;
  const events = [];
  for (const entry of body.usageEvents) {
    if (!isRecord(entry)) return null;
    const at = entry.timestamp;
    const charged = entry.chargedCents;
    if (typeof at !== "string" && typeof at !== "number") return null;
    if (typeof charged !== "number" || !Number.isFinite(charged)) return null;
    events.push({
      at: String(at),
      chargedCents: charged,
      chargeable: entry.isChargeable !== false,
      headless: entry.isHeadless === true,
    });
  }
  const pagination = isRecord(body.pagination) ? body.pagination : {};
  return { events, hasNext: pagination.hasNextPage === true };
}

export function parseOpenAiCosts(body: unknown): Record<string, number> | null {
  if (!isRecord(body) || !Array.isArray(body.data)) return null;
  const centsByDay: Record<string, number> = {};
  for (const bucket of body.data) {
    if (!isRecord(bucket) || typeof bucket.start_time !== "number") return null;
    if (!Array.isArray(bucket.results)) return null;
    const day = pacificDate(new Date(bucket.start_time * 1000));
    let cents = centsByDay[day] ?? 0;
    for (const result of bucket.results) {
      if (!isRecord(result) || !isRecord(result.amount)) return null;
      const value = result.amount.value;
      if (typeof value !== "number" || !Number.isFinite(value)) return null;
      cents += centsFromDollars(value);
    }
    centsByDay[day] = cents;
  }
  return centsByDay;
}

/** Anthropic amounts are decimal strings of cents. "123.45" is $1.2345. */
export function parseAnthropicCosts(body: unknown): Record<string, number> | null {
  if (!isRecord(body) || !Array.isArray(body.data)) return null;
  const centsByDay: Record<string, number> = {};
  for (const bucket of body.data) {
    if (!isRecord(bucket) || typeof bucket.starting_at !== "string") return null;
    if (!Array.isArray(bucket.results)) return null;
    const start = new Date(bucket.starting_at);
    if (Number.isNaN(start.getTime())) return null;
    const day = pacificDate(start);
    let cents = centsByDay[day] ?? 0;
    for (const result of bucket.results) {
      if (!isRecord(result) || typeof result.amount !== "string") return null;
      const amount = Number(result.amount);
      if (!Number.isFinite(amount)) return null;
      cents += amount;
    }
    centsByDay[day] = cents;
  }
  return centsByDay;
}

export function combineProviders(
  providers: Array<{ name: string; report: ProviderReport }>,
  days: string[],
): SpendReading {
  const known: ProviderReport[] = [];
  const parts: SpendPart[] = [];
  let missing = 0;
  for (const provider of providers) {
    if (provider.report.state === "unavailable") {
      missing += 1;
      parts.push({ name: provider.name, cents: null, meta: provider.report.note });
      continue;
    }
    const filled = zeroFill(days, provider.report.centsByDay);
    const cents = Math.round(sumDays(filled));
    known.push({ ...provider.report, centsByDay: filled });
    parts.push({ name: provider.name, cents, meta: provider.report.note });
  }
  if (known.length === 0) {
    return {
      cents: null,
      partial: false,
      note: "No API-model bill could be read. Nothing here is estimated.",
      parts,
      days: null,
    };
  }
  const series = days.map((day) =>
    Math.round(
      known.reduce((total, report) => {
        if (report.state !== "reported") return total;
        return total + (report.centsByDay[day] ?? 0);
      }, 0),
    ),
  );
  const cents = series.reduce((total, value) => total + value, 0);
  return {
    cents,
    partial: missing > 0,
    note:
      missing > 0
        ? "Partial. Only providers that returned a bill are in this figure. The others are not counted as zero."
        : "Providers that returned a bill for this window. Not added to Cursor.",
    parts,
    days: series,
  };
}

function unavailable(note: string): SpendReading {
  return { cents: null, partial: false, note, parts: [], days: null };
}

async function readJson(response: Response): Promise<unknown | null> {
  try {
    return (await response.json()) as unknown;
  } catch {
    return null;
  }
}

function basic(key: string): string {
  return `Basic ${Buffer.from(`${key}:`).toString("base64")}`;
}

async function loadCursor(
  window: SpendWindow,
): Promise<SpendReading> {
  const key = teamUsageKey();
  if (!key) {
    return unavailable(
      "TEAM_USAGE_KEY is not connected. This reading stays blank.",
    );
  }
  const events: Array<{
    at: string;
    chargedCents: number;
    chargeable: boolean;
    headless: boolean;
  }> = [];
  let truncated = false;
  for (let page = 1; page <= 12; page += 1) {
    let response: Response;
    try {
      response = await fetch("https://api.cursor.com/teams/filtered-usage-events", {
        method: "POST",
        headers: {
          authorization: basic(key),
          "content-type": "application/json",
        },
        body: JSON.stringify({
          startDate: window.start.getTime(),
          endDate: window.end.getTime() - 1,
          product: "cursor",
          page,
          pageSize: 1000,
        }),
        signal: AbortSignal.timeout(12_000),
      });
    } catch {
      if (page === 1) return unavailable("Cursor did not respond.");
      truncated = true;
      break;
    }
    if (!response.ok) {
      if (page === 1) {
        return unavailable(
          response.status === 401
            ? "Cursor rejected the team API key."
            : "Cursor did not return usage.",
        );
      }
      truncated = true;
      break;
    }
    const parsed = parseCursorPage(await readJson(response));
    if (!parsed) {
      if (page === 1) {
        return unavailable("Cursor returned a usage feed the desk could not read.");
      }
      truncated = true;
      break;
    }
    events.push(...parsed.events);
    if (!parsed.hasNext) break;
    if (page === 12) truncated = true;
  }
  return cursorReading({ events, days: window.days, truncated });
}

async function loadOpenAi(window: SpendWindow): Promise<ProviderReport> {
  const key =
    process.env.OPENAI_ADMIN_KEY?.trim() || process.env.OPENAI_API_KEY?.trim() || "";
  if (!key) {
    return { state: "unavailable", note: "OPENAI_API_KEY is not connected." };
  }
  const params = new URLSearchParams({
    start_time: String(Math.floor(window.start.getTime() / 1000)),
    end_time: String(Math.floor(window.end.getTime() / 1000)),
    bucket_width: "1d",
    limit: "31",
  });
  let response: Response;
  try {
    response = await fetch(`https://api.openai.com/v1/organization/costs?${params}`, {
      headers: { authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    return { state: "unavailable", note: "OpenAI did not respond." };
  }
  if (response.status === 401 || response.status === 403) {
    return {
      state: "unavailable",
      note: "This OpenAI key cannot read organization costs. An admin key in OPENAI_ADMIN_KEY can.",
    };
  }
  if (!response.ok) {
    return { state: "unavailable", note: "OpenAI did not return costs." };
  }
  const parsed = parseOpenAiCosts(await readJson(response));
  if (!parsed) {
    return { state: "unavailable", note: "OpenAI returned a cost report the desk could not read." };
  }
  return {
    state: "reported",
    centsByDay: parsed,
    note: "Organization costs",
  };
}

async function loadAnthropic(window: SpendWindow): Promise<ProviderReport> {
  const key = process.env.ANTHROPIC_API_KEY?.trim() ?? "";
  if (!key) {
    return { state: "unavailable", note: "ANTHROPIC_API_KEY is not connected." };
  }
  const params = new URLSearchParams({
    starting_at: window.start.toISOString().replace(/\.\d{3}Z$/, "Z"),
    ending_at: window.end.toISOString().replace(/\.\d{3}Z$/, "Z"),
    bucket_width: "1d",
    limit: "31",
  });
  let response: Response;
  try {
    response = await fetch(
      `https://api.anthropic.com/v1/organizations/cost_report?${params}`,
      {
        headers: {
          "x-api-key": key,
          "anthropic-version": "2023-06-01",
        },
        signal: AbortSignal.timeout(12_000),
      },
    );
  } catch {
    return { state: "unavailable", note: "Anthropic did not respond." };
  }
  if (response.status === 401 || response.status === 403) {
    return {
      state: "unavailable",
      note: "This Anthropic key cannot read organization costs.",
    };
  }
  if (!response.ok) {
    return { state: "unavailable", note: "Anthropic did not return costs." };
  }
  const parsed = parseAnthropicCosts(await readJson(response));
  if (!parsed) {
    return {
      state: "unavailable",
      note: "Anthropic returned a cost report the desk could not read.",
    };
  }
  return { state: "reported", centsByDay: parsed, note: "Organization costs" };
}

function voyageReport(): ProviderReport {
  const connected = Boolean(process.env.VOYAGE_API_KEY?.trim());
  return {
    state: "unavailable",
    note: connected
      ? "Voyage has no usage API. The key reranks the radar and does not report spend."
      : "VOYAGE_API_KEY is not connected, and Voyage has no usage API.",
  };
}

function xaiReport(): ProviderReport {
  const connected = Boolean(process.env.XAI_API_KEY?.trim());
  return {
    state: "unavailable",
    note: connected
      ? "The xAI key can chat. xAI does not publish a spend API."
      : "XAI_API_KEY is not connected, and xAI does not publish a spend API.",
  };
}

export async function loadSpend(now = new Date()): Promise<DeskSpend> {
  const window = spendWindow(now);
  const key = window.days.join("|");
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  const [cursor, openai, anthropic] = await Promise.all([
    loadCursor(window),
    loadOpenAi(window),
    loadAnthropic(window),
  ]);
  const value: DeskSpend = {
    from: window.days[0]!,
    to: window.days[window.days.length - 1]!,
    dayLabels: window.days,
    cursor,
    api: combineProviders(
      [
        { name: "OpenAI", report: openai },
        { name: "Voyage", report: voyageReport() },
        { name: "xAI", report: xaiReport() },
        { name: "Anthropic", report: anthropic },
      ],
      window.days,
    ),
  };
  cache.set(key, { at: Date.now(), value });
  return value;
}
