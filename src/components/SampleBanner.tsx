import type { RefreshInfo } from "@/lib/types";

export function SampleBanner({ refresh }: { refresh: RefreshInfo }) {
  if (!refresh.using_sample) return null;
  return (
    <div className="sample rise rise-delay-1">
      <strong>Sample data</strong>
      <span>
        {" "}
        — {refresh.note || "Live RSS/embeddings unavailable. Bind OPENAI_API_KEY for semantic matching."}
      </span>
    </div>
  );
}
