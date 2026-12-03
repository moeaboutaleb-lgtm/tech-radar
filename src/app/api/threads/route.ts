import { requireIdentity } from "../../../../cursor/identity";
import { listThreads } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;

  const threads = await listThreads(identity.sub);
  return Response.json(
    { threads },
    { headers: { "cache-control": "private, no-store" } },
  );
}
