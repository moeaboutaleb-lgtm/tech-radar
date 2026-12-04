import Link from "next/link";
import { headers } from "next/headers";
import { BotDesk } from "@/components/BotDesk";
import { EverydayLedger } from "@/components/EverydayLedger";
import { SpendDesk } from "@/components/SpendDesk";
import { getIdentity } from "../../cursor/identity";
import { loadBotStatus } from "@/lib/bots";
import { formatMoney } from "@/lib/money";
import { plainText } from "@/lib/text";
import { loadSpend } from "@/lib/spend";
import { refreshAfterResponse } from "@/lib/background";
import { ensureSeedThread, gateSettled, getRefreshInfo, radarSnapshot } from "@/lib/store";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

function moneyFact(cents: number | null): string {
  return cents == null ? "—" : formatMoney(cents);
}

export default async function HomePage() {
  const identity = await getIdentity(await headers());
  const ownerSub = identity.verified ? identity.sub : "anonymous-local";
  const signedIn = identity.verified;
  await ensureSeedThread(ownerSub);
  const refresh = await getRefreshInfo();
  refreshAfterResponse(refresh);
  const [radar, spend, bots] = await Promise.all([
    radarSnapshot(ownerSub),
    signedIn ? loadSpend() : Promise.resolve(null),
    signedIn ? loadBotStatus() : Promise.resolve(null),
  ]);
  const settled = gateSettled(refresh);
  const cursor = spend?.cursor;
  const api = spend?.api;
  const botStatus = bots ?? {
    chatConnected: false,
    team: null,
    teamNote: "Sign in to read Grok Bot status.",
  };

  return (
    <main id="top">
      <section className="hero wrap">
        <div className="hero-copy">
          <p className="eyebrow">Private desk</p>
          <h1>
            <span>Mahmoud</span>
            <span>Aboutaleb</span>
          </h1>
          <p className="lede">
            <em>A private desk.</em> Tech Radar on its own page, Cursor on its own
            reading, the model APIs on theirs, a chat with Grok, and a ledger with
            no bank.
          </p>
        </div>
        <aside className="facts" aria-label="Readings">
          <Link className="fact" href="/radar">
            <span className="fact-k">On the radar</span>
            <span className="fact-n">{radar.posts}</span>
            <span className="fact-s">
              {settled ? (radar.posts === 1 ? "live post" : "live posts") : "Scoring live posts"}
            </span>
          </Link>
          <a className="fact" href="#cursor">
            <span className="fact-k">Cursor · 30 days</span>
            <span className="fact-n">{moneyFact(cursor?.cents ?? null)}</span>
            <span className="fact-s">
              {cursor?.partial ? "Partial · the product, not the models" : "The product, not the models"}
            </span>
          </a>
          <a className="fact" href="#models">
            <span className="fact-k">API models · 30 days</span>
            <span className="fact-n">{moneyFact(api?.cents ?? null)}</span>
            <span className="fact-s">
              {api?.partial ? "Partial · OpenAI, Voyage, and the others" : "OpenAI, Voyage, and the others"}
            </span>
          </a>
          <a className="fact" href="#bots">
            <span className="fact-k">Grok</span>
            <span className="fact-n">{botStatus.chatConnected ? "Live" : "—"}</span>
            <span className="fact-s">
              {botStatus.chatConnected ? "Chat is connected" : "Chat is not connected"}
            </span>
          </a>
        </aside>
      </section>

      <section id="radar" className="band">
        <div className="wrap">
          <div className="sec-head">
            <div>
              <p className="kicker">01</p>
              <h2>Tech Radar</h2>
              <p className="dek">
                {settled
                  ? "Live posts, opened on their own page. "
                  : "Posts appear after Voyage rerank-3 admits them. "}
                {radar.threads.map((thread) => thread.name).join(" · ") || "No threads yet."}
              </p>
            </div>
          </div>
          <div className="live-list">
            {radar.latest.length === 0 ? (
              <p className="empty">
                {settled ? "No live posts in the window yet." : "Scoring live posts."}
              </p>
            ) : (
              radar.latest.map((post) => (
                <Link className="live-row" key={post.id} href="/radar">
                  <span className="live-source">{post.source}</span>
                  <span className="live-title">{plainText(post.title)}</span>
                </Link>
              ))
            )}
          </div>
          <Link className="open-radar" href="/radar">
            Open Tech Radar
          </Link>
        </div>
      </section>

      {spend ? <SpendDesk spend={spend} /> : null}
      <BotDesk status={botStatus} />
      <EverydayLedger />

      <footer className="colophon">
        <div className="wrap">
          <p>
            Cursor and API-model figures appear only when a source returns them.
            Everyday spending is a sample until a bank is connected.
          </p>
          <p>Tech Radar keeps the threads you already have.</p>
        </div>
      </footer>
    </main>
  );
}
