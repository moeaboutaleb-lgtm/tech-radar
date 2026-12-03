import Link from "next/link";
import { headers } from "next/headers";
import { Suspense } from "react";
import { BrandMark } from "@/components/BrandMark";
import { FeedCard } from "@/components/FeedCard";
import { ModeToggle } from "@/components/ModeToggle";
import { RefreshButton } from "@/components/RefreshButton";
import { SampleBanner } from "@/components/SampleBanner";
import { getIdentity } from "../../../../cursor/identity";
import { getFeed } from "@/lib/store";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ view?: string }>;
};

export default async function ThreadPage({ params, searchParams }: PageProps) {
  const { id } = await params;
  const { view } = await searchParams;
  const mode = view === "all" ? "all" : "top";

  const identity = await getIdentity(await headers());
  const ownerSub = identity.verified ? identity.sub : "anonymous-local";
  const feed = await getFeed({ ownerSub, threadId: id, mode });

  if (!feed) {
    return (
      <main className="shell narrow">
        <BrandMark />
        <h1 className="missing-title">Thread not found</h1>
        <Link href="/" className="link-teal">
          Back to Tech Radar
        </Link>
      </main>
    );
  }

  const { thread, items, refresh } = feed;

  return (
    <main className="shell shell-tight">
      <header className="thread-head rise">
        <div>
          <Link href="/" className="inline-block">
            <BrandMark />
          </Link>
          <h1 className="thread-title">{thread.name}</h1>
          <p className="summary">
            Hybrid keyword + semantic match across news, blogs, YouTube, and
            LinkedIn. Vendor changelogs are excluded or heavily downranked.
            Soft Top cap ~{mode === "top" ? "40" : "off"}.
          </p>
          <div className="chips">
            {thread.tags.map((tag) => (
              <span key={tag} className="chip-signal">
                {tag}
              </span>
            ))}
          </div>
        </div>
        <div className="stack">
          <Suspense fallback={<div className="skeleton" />}>
            <ModeToggle threadId={thread.id} />
          </Suspense>
          <RefreshButton />
          <p className="fine">
            Cached for fast open · last refresh{" "}
            {new Date(refresh.last_refreshed_at).toLocaleString("en-US", {
              timeZone: "America/Los_Angeles",
              month: "short",
              day: "numeric",
              hour: "numeric",
              minute: "2-digit",
            })}{" "}
            PT
          </p>
        </div>
      </header>

      <div className="banner-wrap">
        <SampleBanner refresh={refresh} />
      </div>

      <section className="card-grid">
        {items.map((item, index) => (
          <FeedCard key={item.id} item={item} index={index} />
        ))}
      </section>

      {items.length === 0 ? (
        <p className="empty">
          No articles in the 30-day window yet. Hit Refresh to ingest feeds.
        </p>
      ) : null}
    </main>
  );
}
