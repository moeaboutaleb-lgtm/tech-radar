"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function TagEditor({ threadId, tags }: { threadId: string; tags: string[] }) {
  const router = useRouter();
  const [value, setValue] = useState(tags.join(", "));
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/threads/${threadId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tags: value.split(",") }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setMessage(body?.error || "Tags were not changed.");
        return;
      }
      setMessage("Tags saved on this thread.");
      router.refresh();
    } catch {
      setMessage("Tags were not changed.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="tag-form" onSubmit={onSubmit}>
      <label htmlFor="thread-tags">Tags on this thread</label>
      <input
        id="thread-tags"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        autoComplete="off"
        maxLength={400}
      />
      <button type="submit" disabled={pending}>
        {pending ? "Saving" : "Save tags"}
      </button>
      <p className="fine">
        Saving keeps this thread and replaces its tags.
        {message ? ` ${message}` : ""}
      </p>
    </form>
  );
}
