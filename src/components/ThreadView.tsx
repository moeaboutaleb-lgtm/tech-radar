import Link from "next/link";
import { headers } from "next/headers";
import { Suspense } from "react";
import { getIdentity } from "../../cursor/identity";
import { refreshAfterResponse } from "@/lib/background";
import { feedHasLivePosts, gateSettled, getFeed, listThreads } from "@/lib/store";
import { FeedCard } from "./FeedCard";
import { ModeToggle } from "./ModeToggle";
import { RefreshButton } from "./RefreshButton";
import { SampleBanner } from "./SampleBanner";
import { TagEditor } from "./TagEditor";

export async function ThreadView({
  threadId,
  mode,
}: {
  threadId: string;
  mode: "top" | "all";
}) {
  const identity = await getIdentity(await headers());
  const ownerSub = identity.verified ? identity.sub : "anonymous-local";
  const [feed, threads] = await Promise.all([
    getFeed({ ownerSub, threadId, mode }),
    listThreads(ownerSub),
  ]);

  if (feed) refreshAfterResponse(feed.refresh);

  if (!feed) {
    return (
      <main className="band">
        <div className="wrap">
          <h1 className="thread-title">Thread not found</h1>
          <Link className="open-radar" href="/radar">
            Back to Tech Radar
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="band">
      <div className="wrap">
        <p className="kicker">Tech Radar</p>
        <h1 className="thread-title">{feed.thread.name}</h1>
        <p className="dek">
          {feedHasLivePosts(feed.refresh)
            ? "Posts found by searching these tags across news, blogs, YouTube, and public LinkedIn posts. A post stays when Voyage rerank-3 scores it at or above the cutoff."
            : gateSettled(feed.refresh)
              ? "No posts scored at or above the purpose cutoff."
              : "These tags are being searched and scored in the background. Nothing is shown until Voyage rerank-3 passes it."}
        </p>
        <nav className="thread-switch" aria-label="Threads">
          {threads.map((thread) => (
            <Link
              key={thread.id}
              href={`/threads/${thread.id}`}
              aria-current={thread.id === feed.thread.id ? "page" : undefined}
            >
              {thread.name}
            </Link>
          ))}
        </nav>
        <div className="tag-row">
          {feed.thread.tags.map((tag) => (
            <span key={tag}>{tag}</span>
          ))}
        </div>
        <TagEditor key={feed.thread.id} threadId={feed.thread.id} tags={feed.thread.tags} />
        <div className="tool-row">
          <Suspense>
            <ModeToggle threadId={feed.thread.id} />
          </Suspense>
          <RefreshButton />
          <p className="fine">
            Last refresh{" "}
            {new Date(feed.refresh.last_refreshed_at).toLocaleString("en-US", {
              timeZone: "America/Los_Angeles",
              month: "short",
              day: "numeric",
              hour: "numeric",
              minute: "2-digit",
            })}{" "}
            PT · {mode === "top" ? "Top" : "All"}
          </p>
        </div>
        <SampleBanner refresh={feed.refresh} />
        <section className="post-grid">
          {feed.items.map((item) => (
            <FeedCard key={item.id} item={item} />
          ))}
        </section>
        {feed.items.length === 0 ? (
          <p className="empty">No posts in the 30-day window for these tags.</p>
        ) : null}
      </div>
    </main>
  );
}
