"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

export function ModeToggle({ threadId }: { threadId: string }) {
  const params = useSearchParams();
  const mode = params.get("view") === "all" ? "all" : "top";
  const base = `/threads/${threadId}`;

  return (
    <div className="choices" role="group" aria-label="Feed length">
      <Link href={base} className="choice" aria-pressed={mode === "top"}>
        Top
      </Link>
      <Link href={`${base}?view=all`} className="choice" aria-pressed={mode === "all"}>
        All
      </Link>
    </div>
  );
}
