"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

export function ModeToggle({ threadId }: { threadId: string }) {
  const params = useSearchParams();
  const mode = params.get("view") === "all" ? "all" : "top";

  return (
    <div className="toggle">
      <Link href={`/threads/${threadId}`} className={mode === "top" ? "on" : ""}>
        Top
      </Link>
      <Link
        href={`/threads/${threadId}?view=all`}
        className={mode === "all" ? "on" : ""}
      >
        All
      </Link>
    </div>
  );
}
