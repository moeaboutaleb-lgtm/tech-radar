import type { RefreshInfo } from "@/lib/types";

export function SampleBanner({ refresh }: { refresh: RefreshInfo }) {
  if (/Purpose gate kept [1-9]/.test(refresh.note)) return null;
  if (!refresh.note || refresh.note === "Never refreshed") return null;
  return <p className="sample-flag">{refresh.note}</p>;
}
