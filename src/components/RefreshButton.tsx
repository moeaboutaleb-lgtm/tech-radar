"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

export function RefreshButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  async function onRefresh() {
    setError(null);
    try {
      const res = await fetch("/api/refresh", { method: "POST" });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(body?.error || "Refresh failed");
      }
      startTransition(() => {
        router.refresh();
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Refresh failed");
    }
  }

  return (
    <div className="refresh">
      <button type="button" onClick={onRefresh} disabled={pending} className="btn-signal">
        <span className={pending ? "dot pulse" : "dot"} aria-hidden />
        {pending ? "Refreshing…" : "Refresh"}
      </button>
      {error ? <p className="danger">{error}</p> : null}
    </div>
  );
}
