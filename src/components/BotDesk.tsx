"use client";

import { useState } from "react";
import type { BotStatus } from "@/lib/bots";

type Turn = { role: "user" | "assistant"; content: string };

export function BotDesk({ status }: { status: BotStatus }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    const content = draft.trim();
    if (!content || pending || !status.chatConnected) return;
    const next = [...turns, { role: "user" as const, content }];
    setTurns(next);
    setDraft("");
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/bots/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: next.slice(-8) }),
      });
      const body = (await response.json().catch(() => null)) as { reply?: string; error?: string } | null;
      if (!response.ok || !body?.reply) {
        setError(body?.error || "Grok did not answer.");
        return;
      }
      setTurns([...next, { role: "assistant", content: body.reply }]);
    } catch {
      setError("Grok did not respond. Nothing else was invented.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section id="bots" className="band">
      <div className="wrap">
        <div className="sec-head">
          <div>
            <p className="kicker">03</p>
            <h2>Grok bots</h2>
            <p className="dek">
              A chat with Grok when the xAI key is connected, and the team switch when
              Cursor reports it. Stopped or missing connections stay blank.
            </p>
          </div>
        </div>
        <div className="bots-grid">
          <div className="bot-list">
            <article className="bot">
              <div>
                <h3>Grok</h3>
                <p>{status.chatConnected ? "Chat is connected." : "Chat is not connected."}</p>
              </div>
              <p className="bot-state">{status.chatConnected ? "Connected" : "Not connected"}</p>
            </article>
            <article className="bot">
              <div>
                <h3>Team Grok Bot</h3>
                <p>{status.team?.note ?? status.teamNote}</p>
              </div>
              <p className="bot-state">
                {status.team ? (status.team.enabled ? "Enabled" : "Disabled") : "Blank"}
              </p>
            </article>
          </div>
          <aside className="sketch live-chat" aria-label="Chat with Grok">
            <div className="sketch-head">
              <p className="flag">
                {status.chatConnected ? "Live · xAI" : "Not connected"}
              </p>
              <h3>Grok</h3>
              <p className="bot-state">
                {status.chatConnected ? "Ready" : "No key"}
              </p>
            </div>
            <div className="chat">
              <p className="chat-kicker">Chat with Grok</p>
              <ol className="chat-log" aria-live="polite">
                {turns.length === 0 ? (
                  <li className="turn">
                    <p className="say">
                      {status.chatConnected
                        ? "The thread starts empty."
                        : "Nothing is sent until an xAI key is connected."}
                    </p>
                  </li>
                ) : (
                  turns.map((turn, index) => (
                    <li className="turn" key={`${turn.role}-${index}`}>
                      <p className={turn.role === "assistant" ? "who machine" : "who"}>
                        {turn.role === "assistant" ? "grok" : "you"}
                      </p>
                      <p className="say">{turn.content}</p>
                    </li>
                  ))
                )}
              </ol>
              <form className="composer" onSubmit={onSubmit}>
                <label className="sr" htmlFor="chat-input">
                  Message Grok
                </label>
                <input
                  id="chat-input"
                  name="message"
                  type="text"
                  maxLength={2000}
                  autoComplete="off"
                  value={draft}
                  disabled={!status.chatConnected || pending}
                  placeholder={status.chatConnected ? "Write to Grok" : "Chat is not connected"}
                  onChange={(event) => setDraft(event.target.value)}
                />
                <button type="submit" disabled={!status.chatConnected || pending}>
                  {pending ? "Sending" : "Send"}
                </button>
              </form>
              {error ? <p className="fine">{error}</p> : null}
              <p className="fine">
                {status.chatConnected
                  ? "Sending delivers this thread to xAI."
                  : "Sending is off. The desk does not invent a reply."}
              </p>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
