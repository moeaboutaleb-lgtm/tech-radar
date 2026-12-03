import type { RefreshInfo } from "@/lib/types";

export function SampleBanner({ refresh }: { refresh: RefreshInfo }) {
  if (!refresh.using_sample) return null;
  return (
    <div className="rise rise-delay-1 rounded-2xl border border-[rgba(255,180,90,0.35)] bg-[rgba(255,180,90,0.08)] px-4 py-3 text-sm text-[var(--amber)]">
      <strong className="font-semibold">Sample data</strong>
      <span className="text-[rgba(255,180,90,0.85)]">
        {" "}
        — {refresh.note || "Live RSS/embeddings unavailable. Bind OPENAI_API_KEY for semantic matching."}
      </span>
    </div>
  );
}
