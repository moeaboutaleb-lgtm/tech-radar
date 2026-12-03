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
      className={`card feed-card rise ${delayClass}`}
    >
      <div className="card-media">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={image}
          alt=""
          className="feed-thumb"
          loading={index < 4 ? "eager" : "lazy"}
        />
        <div className="card-shade" />
        <div className="card-chips">
          <span className="chip chip-upper">{item.source_kind}</span>
          <span className="chip">{item.source_name}</span>
        </div>
        {item.source_kind === "youtube" ? (
          <div className="play" aria-hidden>
            <span>▶</span>
          </div>
        ) : null}
        <h3 className="card-title">{item.title}</h3>
      </div>

      <div className="card-body">
        <p className="clamp-2">{item.summary}</p>
        <div className="meta">
          <span className="teal">{relativeTime(item.published_at)}</span>
          <span aria-hidden>·</span>
          <span>fit {(item.fit_score * 100).toFixed(0)}%</span>
          {item.engagement_score != null ? (
            <>
              <span aria-hidden>·</span>
              <span>eng {(item.engagement_score * 100).toFixed(0)}</span>
            </>
          ) : null}
          {item.matched_tags.slice(0, 3).map((tag) => (
            <span key={tag} className="chip-signal">
              {tag}
            </span>
          ))}
        </div>
      </div>
    </a>
  );
}
