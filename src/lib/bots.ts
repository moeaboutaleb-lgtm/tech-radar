import { teamUsageKey } from "./spend";

export type ChatTurn = {
  role: "user" | "assistant";
  content: string;
};

export type BotStatus = {
  chatConnected: boolean;
  team: { enabled: boolean; note: string } | null;
  teamNote: string;
};

const hits = new Map<string, number[]>();

export function sanitizeChat(body: unknown): ChatTurn[] | null {
  if (!isRecord(body) || !Array.isArray(body.messages)) return null;
  if (body.messages.length === 0 || body.messages.length > 8) return null;
  const turns: ChatTurn[] = [];
  for (const entry of body.messages) {
    if (!isRecord(entry)) return null;
    if (entry.role !== "user" && entry.role !== "assistant") return null;
    if (typeof entry.content !== "string") return null;
    const content = entry.content.replace(/\s+/g, " ").trim();
    if (!content || content.length > 2000) return null;
    turns.push({ role: entry.role, content });
  }
  if (turns[turns.length - 1]?.role !== "user") return null;
  return turns;
}

export function allowChat(sub: string, now = Date.now()): boolean {
  const recent = (hits.get(sub) ?? []).filter((at) => now - at < 10 * 60 * 1000);
  if (recent.length >= 20) {
    hits.set(sub, recent);
    return false;
  }
  recent.push(now);
  hits.set(sub, recent);
  return true;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function parseGrokReply(body: unknown): string | null {
  if (!isRecord(body) || !Array.isArray(body.choices)) return null;
  const choice = body.choices[0];
  if (!isRecord(choice) || !isRecord(choice.message)) return null;
  const content = choice.message.content;
  if (typeof content !== "string") return null;
  const text = content.trim();
  return text ? text.slice(0, 4000) : null;
}

export async function loadBotStatus(): Promise<BotStatus> {
  const chatConnected = Boolean(process.env.XAI_API_KEY?.trim());
  const key = teamUsageKey();
  if (!key) {
    return {
      chatConnected,
      team: null,
      teamNote: "TEAM_USAGE_KEY is not connected, so team Grok Bot status is blank.",
    };
  }
  let response: Response;
  try {
    response = await fetch("https://api.cursor.com/grok-bot/capabilities", {
      headers: {
        authorization: `Basic ${Buffer.from(`${key}:`).toString("base64")}`,
      },
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    return {
      chatConnected,
      team: null,
      teamNote: "Cursor did not return Grok Bot status.",
    };
  }
  if (!response.ok) {
    return {
      chatConnected,
      team: null,
      teamNote:
        response.status === 401
          ? "Cursor rejected the team API key for Grok Bot status."
          : "Cursor did not return Grok Bot status.",
    };
  }
  let body: unknown;
  try {
    body = (await response.json()) as unknown;
  } catch {
    return {
      chatConnected,
      team: null,
      teamNote: "Cursor returned a Grok Bot status the desk could not read.",
    };
  }
  if (!isRecord(body) || typeof body.enabled !== "boolean") {
    return {
      chatConnected,
      team: null,
      teamNote: "Cursor returned a Grok Bot status the desk could not read.",
    };
  }
  return {
    chatConnected,
    team: {
      enabled: body.enabled,
      note: body.enabled
        ? "Enabled for the team. This is policy, not a live session."
        : "Disabled for the team.",
    },
    teamNote: "Read from Cursor.",
  };
}

export async function completeGrokChat(turns: ChatTurn[]): Promise<string> {
  const key = process.env.XAI_API_KEY?.trim() ?? "";
  if (!key) {
    throw new ChatUnavailable("XAI_API_KEY is not connected. Nothing was sent.");
  }
  const model = process.env.XAI_MODEL?.trim() || "grok-4.7";
  let response: Response;
  try {
    response = await fetch("https://api.x.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0.4,
        max_tokens: 400,
        messages: [
          {
            role: "system",
            content:
              "You are Grok on a private desk. Answer briefly. You only know the messages in this chat.",
          },
          ...turns,
        ],
      }),
      signal: AbortSignal.timeout(25_000),
    });
  } catch {
    throw new ChatUnavailable("Grok did not respond. Nothing else was invented.");
  }
  if (response.status === 401 || response.status === 403) {
    throw new ChatUnavailable("xAI rejected the key. Nothing was saved as a reply.");
  }
  if (!response.ok) {
    throw new ChatUnavailable("Grok did not answer.");
  }
  let body: unknown;
  try {
    body = (await response.json()) as unknown;
  } catch {
    throw new ChatUnavailable("Grok returned a reply the desk could not read.");
  }
  const text = parseGrokReply(body);
  if (!text) throw new ChatUnavailable("Grok returned an empty reply.");
  return text;
}

export class ChatUnavailable extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChatUnavailable";
  }
}
