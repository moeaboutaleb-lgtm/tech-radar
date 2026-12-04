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
      const response = await fetch("/api/refresh", { method: "POST" });
      if (!response.ok) throw new Error("Refresh failed");
      startTransition(() => router.refresh());
    } catch {
      setError("Refresh failed. The feed was left as it was.");
    }
  }

  return (
    <>
      <button type="button" onClick={onRefresh} disabled={pending}>
        {pending ? "Refreshing" : "Refresh"}
      </button>
      {error ? <p className="fine">{error}</p> : null}
    </>
  );
}
