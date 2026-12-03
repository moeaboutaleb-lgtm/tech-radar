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
      <main className="relative z-10 mx-auto max-w-3xl px-5 py-20">
        <BrandMark />
        <h1 className="font-display mt-6 text-4xl">Thread not found</h1>
        <Link href="/" className="mt-6 inline-block text-[var(--teal)]">
          Back to Tech Radar
        </Link>
      </main>
    );
  }

  const { thread, items, refresh } = feed;

  return (
    <main className="relative z-10 mx-auto w-full max-w-6xl flex-1 px-5 pb-20 pt-8 sm:px-8">
      <header className="rise mb-8 flex flex-wrap items-end justify-between gap-6 border-b border-[var(--line)] pb-6">
        <div>
          <Link href="/" className="inline-block">
            <BrandMark />
          </Link>
          <h1 className="font-display mt-4 text-4xl tracking-tight sm:text-5xl">
            {thread.name}
          </h1>
          <p className="mt-3 max-w-2xl text-[var(--fog)]">
            Hybrid keyword + semantic match across news, blogs, YouTube, and
            LinkedIn. Vendor changelogs are excluded or heavily downranked.
            Soft Top cap ~{mode === "top" ? "40" : "off"}.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {thread.tags.map((tag) => (
              <span key={tag} className="chip-signal rounded-md px-2.5 py-1 text-xs">
                {tag}
              </span>
            ))}
          </div>
        </div>
        <div className="flex flex-col items-stretch gap-3 sm:items-end">
          <Suspense
            fallback={
              <div className="h-10 w-36 rounded-xl border border-[var(--line)]" />
            }
          >
            <ModeToggle threadId={thread.id} />
          </Suspense>
          <RefreshButton />
          <p className="max-w-xs text-right text-[11px] leading-relaxed text-[var(--fog)]">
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

      <div className="mb-6">
        <SampleBanner refresh={refresh} />
      </div>

      <section className="grid gap-5 md:grid-cols-2">
        {items.map((item, index) => (
          <FeedCard key={item.id} item={item} index={index} />
        ))}
      </section>

      {items.length === 0 ? (
        <p className="mt-10 text-[var(--fog)]">
          No articles in the 30-day window yet. Hit Refresh to ingest feeds.
        </p>
      ) : null}
    </main>
  );
}
