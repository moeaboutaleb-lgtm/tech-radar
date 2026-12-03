import type { FeedItem } from "@/lib/types";

function relativeTime(iso: string): string {
  const delta = Date.now() - new Date(iso).getTime();
  const hours = Math.round(delta / 3_600_000);
  if (hours < 1) return "just now";
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

function fallbackThumb(seed: string): string {
  // Deterministic Unsplash-style fallback so every card stays image-forward.
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  const ids = [
    "1677442136019-21780ecad995",
    "1555949963-aa79dcee981c",
    "1518770660439-4636190af475",
    "1558494949-ef010cbdcc31",
    "1485827404703-89b55fcc595e",
    "1550751827-4bd374c3f58b",
    "1451187580459-43490279c0fa",
    "1526374965328-7f61d4dc18c5",
  ];
  const id = ids[h % ids.length];
  return `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=1200&q=80`;
}

export function FeedCard({
  item,
  index,
}: {
  item: FeedItem;
  index: number;
}) {
  const image = item.image_url || fallbackThumb(item.id || item.url);
  const delayClass =
    index % 3 === 0 ? "rise-delay-1" : index % 3 === 1 ? "rise-delay-2" : "rise-delay-3";

  return (
    <a
      href={item.url}
      target="_blank"
      rel="noopener noreferrer"
      className={`feed-card rise ${delayClass} group relative block overflow-hidden rounded-2xl border border-[var(--line)] bg-[rgba(7,22,30,0.78)]`}
    >
      <div className="relative aspect-[16/10] overflow-hidden bg-[var(--ink-2)]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={image}
          alt=""
          className="feed-thumb h-full w-full object-cover"
          loading={index < 4 ? "eager" : "lazy"}
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[rgba(4,14,20,0.92)] via-[rgba(4,14,20,0.25)] to-transparent" />
        <div className="absolute left-3 top-3 flex flex-wrap gap-2">
          <span className="chip rounded-md px-2 py-1 text-[11px] uppercase tracking-[0.14em]">
            {item.source_kind}
          </span>
          <span className="chip rounded-md px-2 py-1 text-[11px] tracking-wide">
            {item.source_name}
          </span>
        </div>
        {item.source_kind === "youtube" ? (
          <div
            className="pointer-events-none absolute inset-0 flex items-center justify-center"
            aria-hidden
          >
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[rgba(4,14,20,0.72)] text-[var(--signal)] ring-1 ring-[rgba(214,255,75,0.45)] backdrop-blur-sm transition group-hover:scale-105">
              ▶
            </span>
          </div>
        ) : null}
        <div className="absolute bottom-3 left-3 right-3">
          <h3 className="font-display text-[1.35rem] leading-tight tracking-tight text-[var(--paper)] sm:text-[1.55rem]">
            {item.title}
          </h3>
        </div>
      </div>

      <div className="space-y-3 px-4 py-4 sm:px-5 sm:py-5">
        <p className="line-clamp-2 text-[0.95rem] leading-relaxed text-[var(--fog)]">
          {item.summary}
        </p>
        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--fog)]">
          <span className="text-[var(--teal)]">{relativeTime(item.published_at)}</span>
          <span aria-hidden>·</span>
          <span>fit {(item.fit_score * 100).toFixed(0)}%</span>
          {item.engagement_score != null ? (
            <>
              <span aria-hidden>·</span>
              <span>eng {(item.engagement_score * 100).toFixed(0)}</span>
            </>
          ) : null}
          {item.matched_tags.slice(0, 3).map((tag) => (
            <span key={tag} className="chip-signal rounded-md px-2 py-0.5">
              {tag}
            </span>
          ))}
        </div>
      </div>
    </a>
  );
}
