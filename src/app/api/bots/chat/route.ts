import { requireIdentity } from "../../../../../cursor/identity";
import {
  ChatUnavailable,
  allowChat,
  completeGrokChat,
  sanitizeChat,
} from "@/lib/bots";

export const dynamic = "force-dynamic";

const privateJson = { "cache-control": "private, no-store" };

export async function POST(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;

  let body: unknown;
  try {
    body = (await request.json()) as unknown;
  } catch {
    return Response.json({ error: "Send a short message." }, { status: 400, headers: privateJson });
  }
  const turns = sanitizeChat(body);
  if (!turns) {
    return Response.json({ error: "Send a short message." }, { status: 400, headers: privateJson });
  }
  if (!allowChat(identity.sub)) {
    return Response.json(
      { error: "The chat is pausing. Try again in a few minutes." },
      { status: 429, headers: privateJson },
    );
  }

  try {
    const reply = await completeGrokChat(turns);
    return Response.json({ reply }, { headers: privateJson });
  } catch (error) {
    const message =
      error instanceof ChatUnavailable ? error.message : "Grok did not answer.";
    return Response.json({ error: message }, { status: 503, headers: privateJson });
  }
}
