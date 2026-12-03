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
    <main className="shell">
      <header className="topbar rise">
        <BrandMark large />
        <div className="identity">
          <p>
            {identity.verified
              ? identity.simulated
                ? `Preview as ${identity.name}`
                : identity.name || "Signed in"
              : "Private app"}
          </p>
          <p className="teal">30-day radar window</p>
        </div>
      </header>

      <section className="lede rise rise-delay-1">
        <p>
          Third-party news, blogs, YouTube, and LinkedIn — threaded by the
          technologies you care about, ranked by fit, recency, and coverage
          signal.
        </p>
        {primary ? (
          <div className="actions">
            <Link href={`/threads/${primary.id}`} className="btn-signal">
              Open {primary.name}
            </Link>
            <span className="muted">Tags: {primary.tags.join(" · ")}</span>
          </div>
        ) : null}
      </section>

      <section className="section rise rise-delay-2">
        <h2 className="section-title">Your threads</h2>
        <ul className="thread-grid">
          {threads.map((thread) => (
            <li key={thread.id}>
              <Link href={`/threads/${thread.id}`} className="thread-card feed-card">
                <p className="thread-name">{thread.name}</p>
                <p className="muted">{thread.tags.join(" · ")}</p>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
