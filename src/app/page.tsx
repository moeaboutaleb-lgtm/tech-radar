import Link from "next/link";
import { headers } from "next/headers";
import { BrandMark } from "@/components/BrandMark";
import { getIdentity } from "../../cursor/identity";
import { ensureSeedThread, listThreads } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const identity = await getIdentity(await headers());
  const ownerSub = identity.verified ? identity.sub : "anonymous-local";
  await ensureSeedThread(ownerSub);
  const threads = await listThreads(ownerSub);
  const primary = threads[0];

  return (
    <main className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col px-5 pb-16 pt-10 sm:px-8 sm:pt-14">
      <header className="rise mb-12 flex items-start justify-between gap-6">
        <BrandMark large />
        <div className="hidden text-right text-sm text-[var(--fog)] sm:block">
          <p>
            {identity.verified
              ? identity.simulated
                ? `Preview as ${identity.name}`
                : identity.name || "Signed in"
              : "Private app"}
          </p>
          <p className="mt-1 text-[var(--teal)]">30-day radar window</p>
        </div>
      </header>

      <section className="rise rise-delay-1 max-w-2xl">
        <p className="text-lg leading-relaxed text-[var(--fog)] sm:text-xl">
          Third-party news, blogs, YouTube, and LinkedIn — threaded by the
          technologies you care about, ranked by fit, recency, and coverage
          signal.
        </p>
        {primary ? (
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              href={`/threads/${primary.id}`}
              className="btn-signal inline-flex rounded-xl px-5 py-3 text-sm"
            >
              Open {primary.name}
            </Link>
            <span className="text-sm text-[var(--fog)]">
              Tags: {primary.tags.join(" · ")}
            </span>
          </div>
        ) : null}
      </section>

      <section className="rise rise-delay-2 mt-16">
        <h2 className="font-display text-2xl tracking-tight text-[var(--paper)]">
          Your threads
        </h2>
        <ul className="mt-6 grid gap-4 sm:grid-cols-2">
          {threads.map((thread) => (
            <li key={thread.id}>
              <Link
                href={`/threads/${thread.id}`}
                className="feed-card block rounded-2xl border border-[var(--line)] bg-[rgba(7,22,30,0.72)] p-5"
              >
                <p className="font-display text-2xl tracking-tight">
                  {thread.name}
                </p>
                <p className="mt-2 text-sm text-[var(--fog)]">
                  {thread.tags.join(" · ")}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
