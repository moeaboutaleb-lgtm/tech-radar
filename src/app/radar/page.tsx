import { headers } from "next/headers";
import { ThreadView } from "@/components/ThreadView";
import { getIdentity } from "../../../cursor/identity";
import { listThreads } from "@/lib/store";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

type PageProps = {
  searchParams: Promise<{ thread?: string; view?: string }>;
};

export default async function RadarPage({ searchParams }: PageProps) {
  const { thread, view } = await searchParams;
  const identity = await getIdentity(await headers());
  const ownerSub = identity.verified ? identity.sub : "anonymous-local";
  const threads = await listThreads(ownerSub);
  const selected = threads.find((item) => item.id === thread) ?? threads[0];
  if (!selected) {
    return (
      <main className="band">
        <div className="wrap">
          <h1 className="thread-title">Tech Radar</h1>
          <p className="dek">No threads yet.</p>
        </div>
      </main>
    );
  }
  return (
    <ThreadView threadId={selected.id} mode={view === "all" ? "all" : "top"} />
  );
}
