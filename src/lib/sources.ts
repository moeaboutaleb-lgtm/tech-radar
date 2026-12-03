import type { Source } from "./types";

/**
 * Curated sources: news + blogs (RSS), YouTube channels (Atom), LinkedIn (API when keyed).
 * No X/Twitter.
 */
export const CURATED_SOURCES: Omit<Source, "active">[] = [
  {
    id: "src-techcrunch-ai",
    name: "TechCrunch AI",
    feed_url: "https://techcrunch.com/category/artificial-intelligence/feed/",
    kind: "news",
    authority_score: 0.82,
  },
  {
    id: "src-verge-ai",
    name: "The Verge AI",
    feed_url: "https://www.theverge.com/rss/ai-artificial-intelligence/index.xml",
    kind: "news",
    authority_score: 0.8,
  },
  {
    id: "src-ars",
    name: "Ars Technica",
    feed_url: "https://feeds.arstechnica.com/arstechnica/technology-lab",
    kind: "news",
    authority_score: 0.86,
  },
  {
    id: "src-mit-tr",
    name: "MIT Technology Review",
    feed_url: "https://www.technologyreview.com/feed/",
    kind: "news",
    authority_score: 0.9,
  },
  {
    id: "src-ieee",
    name: "IEEE Spectrum",
    feed_url: "https://spectrum.ieee.org/feeds/feed.rss",
    kind: "news",
    authority_score: 0.88,
  },
  {
    id: "src-register",
    name: "The Register",
    feed_url: "https://www.theregister.com/software/ai_ml/headlines.atom",
    kind: "news",
    authority_score: 0.72,
  },
  {
    id: "src-simonw",
    name: "Simon Willison",
    feed_url: "https://simonwillison.net/atom/everything/",
    kind: "blog",
    authority_score: 0.92,
  },
  {
    id: "src-lilian",
    name: "Lil'Log",
    feed_url: "https://lilianweng.github.io/index.xml",
    kind: "blog",
    authority_score: 0.94,
  },
  {
    id: "src-huggingface",
    name: "Hugging Face Blog",
    feed_url: "https://huggingface.co/blog/feed.xml",
    kind: "blog",
    authority_score: 0.85,
  },
  {
    id: "src-latent",
    name: "Latent Space",
    feed_url: "https://www.latent.space/feed",
    kind: "blog",
    authority_score: 0.84,
  },
  // YouTube channel Atom feeds (thumbnails via media:group / yt:videoId)
  {
    id: "src-yt-two-minute-papers",
    name: "Two Minute Papers",
    feed_url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCbfYPyITQ-7l4upoX8wnuag",
    kind: "youtube",
    authority_score: 0.86,
  },
  {
    id: "src-yt-yannic",
    name: "Yannic Kilcher",
    feed_url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCZHmQk67mSJgfCCTn7xBfew",
    kind: "youtube",
    authority_score: 0.84,
  },
  {
    id: "src-yt-ai-explained",
    name: "AI Explained",
    feed_url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCNJ1Ymd5yFuUPtn_rcJcwNA",
    kind: "youtube",
    authority_score: 0.8,
  },
  {
    id: "src-yt-andrej",
    name: "Andrej Karpathy",
    feed_url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCXUPKJO5MZQN11PqgIvyuvQ",
    kind: "youtube",
    authority_score: 0.95,
  },
  // LinkedIn — discovered via API when LINKEDIN_ACCESS_TOKEN is set
  {
    id: "src-linkedin-radar",
    name: "LinkedIn tech posts",
    feed_url: "linkedin://member-posts",
    kind: "linkedin",
    authority_score: 0.7,
  },
  // Virtual YouTube search source (YOUTUBE_API_KEY)
  {
    id: "src-yt-search",
    name: "YouTube search",
    feed_url: "youtube://search",
    kind: "youtube",
    authority_score: 0.75,
  },
];

export const RSS_SOURCES = CURATED_SOURCES.filter(
  (s) =>
    (s.kind === "news" || s.kind === "blog" || s.kind === "youtube") &&
    /^https?:\/\//i.test(s.feed_url),
);

export const LINKEDIN_SOURCES = CURATED_SOURCES.filter(
  (s) => s.kind === "linkedin",
);
