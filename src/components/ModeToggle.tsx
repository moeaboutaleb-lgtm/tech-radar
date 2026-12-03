"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

export function ModeToggle({ threadId }: { threadId: string }) {
  const params = useSearchParams();
  const mode = params.get("view") === "all" ? "all" : "top";

  return (
    <div className="inline-flex rounded-xl border border-[var(--line)] bg-[rgba(7,22,30,0.65)] p-1">
      <Link
        href={`/threads/${threadId}`}
        className={`rounded-lg px-3 py-1.5 text-sm transition ${
          mode === "top"
            ? "bg-[rgba(214,255,75,0.16)] text-[var(--signal)]"
            : "text-[var(--fog)] hover:text-[var(--paper)]"
        }`}
      >
        Top
      </Link>
      <Link
        href={`/threads/${threadId}?view=all`}
        className={`rounded-lg px-3 py-1.5 text-sm transition ${
          mode === "all"
            ? "bg-[rgba(214,255,75,0.16)] text-[var(--signal)]"
            : "text-[var(--fog)] hover:text-[var(--paper)]"
        }`}
      >
        All
      </Link>
    </div>
  );
}
