import { httpUrl, plainText } from "@/lib/text";
import type { FeedItem } from "@/lib/types";

function relativeTime(iso: string): string {
  const delta = Date.now() - new Date(iso).getTime();
  const hours = Math.round(delta / 3_600_000);
  if (!Number.isFinite(hours)) return "";
  if (hours < 1) return "just now";
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

export function FeedCard({ item }: { item: FeedItem }) {
  const href = httpUrl(item.url);
  const card = (
    <>
      <div className="post-media">
        {item.image_url && httpUrl(item.image_url) ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={httpUrl(item.image_url)!} alt="" />
        ) : null}
        <div className="post-shade" />
        <div className="post-chips">
          <span className="post-chip">{item.source_kind}</span>
          <span className="post-chip">{item.source_name}</span>
        </div>
        <h3 className="post-title">{plainText(item.title)}</h3>
      </div>
      <div className="post-body">
        <p>{plainText(item.summary)}</p>
        <div className="post-meta">
          <span>{relativeTime(item.published_at)}</span>
          <span>fit {(item.fit_score * 100).toFixed(0)}%</span>
          {item.matched_tags.slice(0, 3).map((tag) => (
            <span key={tag}>{tag}</span>
          ))}
        </div>
      </div>
    </>
  );
  if (!href) return <article className="post">{card}</article>;
  return (
    <a className="post" href={href} target="_blank" rel="noopener noreferrer">
      {card}
    </a>
  );
}
