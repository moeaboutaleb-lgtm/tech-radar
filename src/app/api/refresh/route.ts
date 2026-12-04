import { requireIdentity } from "../../../../cursor/identity";
import { ensureSeedThread, refreshAll } from "@/lib/store";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;

  await ensureSeedThread(identity.sub);
  const info = await refreshAll("manual");
  return Response.json(info, {
    headers: { "cache-control": "private, no-store" },
  });
}
