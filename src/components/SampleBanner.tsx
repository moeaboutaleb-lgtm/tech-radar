import type { RefreshInfo } from "@/lib/types";

export function SampleBanner({ refresh }: { refresh: RefreshInfo }) {
  if (!refresh.using_sample && !refresh.note) return null;
  if (!refresh.using_sample) return null;
  const live = /Purpose gate kept [1-9]/.test(refresh.note);
  return (
    <p className="sample-flag">
      <strong>{live ? "Live posts are in." : "Sample posts."}</strong>{" "}
      {refresh.note || "Live feeds were not available."}
    </p>
  );
}
