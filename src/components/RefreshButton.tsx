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
    <div className="flex flex-col items-start gap-2 sm:items-end">
      <button
        type="button"
        onClick={onRefresh}
        disabled={pending}
        className="btn-signal inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm"
      >
        <span
          className={`inline-block h-2 w-2 rounded-full bg-[#081018] ${pending ? "animate-pulse" : ""}`}
          aria-hidden
        />
        {pending ? "Refreshing…" : "Refresh"}
      </button>
      {error ? <p className="text-xs text-[var(--danger)]">{error}</p> : null}
    </div>
  );
}
