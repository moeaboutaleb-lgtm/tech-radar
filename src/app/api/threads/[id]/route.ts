import { requireIdentity } from "../../../../../cursor/identity";
import { continueSearchAfterResponse } from "@/lib/background";
import { PurposeGateError } from "@/lib/purpose";
import { SearchKeyError } from "@/lib/search";
import { TagUpdateError, updateThreadTags } from "@/lib/store";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const privateJson = { "cache-control": "private, no-store" };

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  const { id } = await context.params;

  let body: unknown;
  try {
    body = (await request.json()) as unknown;
  } catch {
    return Response.json(
      { error: "Tags were not changed." },
      { status: 400, headers: privateJson },
    );
  }
  const tags = (body as { tags?: unknown }).tags;
  if (!Array.isArray(tags) || tags.some((tag) => typeof tag !== "string")) {
    return Response.json(
      { error: "Tags were not changed." },
      { status: 400, headers: privateJson },
    );
  }

  try {
    const { thread, searchPending } = await updateThreadTags(identity.sub, id, tags);
    if (searchPending) continueSearchAfterResponse();
    return Response.json({ thread }, { headers: privateJson });
  } catch (error) {
    if (error instanceof TagUpdateError) {
      return Response.json(
        { error: error.message },
        { status: error.code === "missing" ? 404 : 400, headers: privateJson },
      );
    }
    if (error instanceof PurposeGateError || error instanceof SearchKeyError) {
      return Response.json(
        { error: `Tags were not changed. ${error.message}` },
        { status: 503, headers: privateJson },
      );
    }
    return Response.json(
      { error: "Tags were not changed." },
      { status: 500, headers: privateJson },
    );
  }
}
