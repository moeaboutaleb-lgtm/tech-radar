export type SourceKind = "news" | "blog" | "youtube" | "linkedin";

export type Source = {
  id: string;
  name: string;
  feed_url: string;
  kind: SourceKind;
  authority_score: number;
  active: boolean;
};

export type ArticleItem = {
  id: string;
  source_id: string;
  url: string;
  title: string;
  summary: string;
  image_url: string | null;
  published_at: string;
  engagement_score: number | null;
  is_vendor: boolean;
  vendor_penalty: number;
  content_hash: string;
  embedding: number[] | null;
  publisher?: string | null;
  kind?: SourceKind | null;
  /** Feed tags whose search found this post. */
  tags?: string[];
};

export type Thread = {
  id: string;
  owner_sub: string;
  name: string;
  created_at: string;
  tags: string[];
};

export type FeedItem = {
  id: string;
  url: string;
  title: string;
  summary: string;
  image_url: string | null;
  published_at: string;
  source_name: string;
  source_kind: SourceKind;
  authority_score: number;
  engagement_score: number | null;
  fit_score: number;
  rank_score: number;
  matched_tags: string[];
  keyword_score: number;
  semantic_score: number;
  is_vendor: boolean;
};

export type RefreshInfo = {
  last_refreshed_at: string;
  using_sample: boolean;
  item_count: number;
  note: string;
};
