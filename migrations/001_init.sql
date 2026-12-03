create table if not exists threads (
  id text primary key,
  owner_sub text not null,
  name text not null,
  created_at timestamptz not null default now()
);

create index if not exists threads_owner_idx on threads (owner_sub);

create table if not exists thread_tags (
  thread_id text not null references threads (id) on delete cascade,
  tag text not null,
  primary key (thread_id, tag)
);

create table if not exists sources (
  id text primary key,
  name text not null,
  feed_url text not null unique,
  kind text not null check (kind in ('news', 'blog')),
  authority_score real not null default 0.5,
  active boolean not null default true
);

create table if not exists items (
  id text primary key,
  source_id text not null references sources (id),
  url text not null unique,
  title text not null,
  summary text not null default '',
  image_url text,
  published_at timestamptz not null,
  engagement_score real,
  is_vendor boolean not null default false,
  vendor_penalty real not null default 0,
  content_hash text not null,
  embedding jsonb,
  created_at timestamptz not null default now()
);

create index if not exists items_published_idx on items (published_at desc);

create table if not exists thread_items (
  thread_id text not null references threads (id) on delete cascade,
  item_id text not null references items (id) on delete cascade,
  fit_score real not null default 0,
  rank_score real not null default 0,
  matched_tags text[] not null default '{}',
  keyword_score real not null default 0,
  semantic_score real not null default 0,
  primary key (thread_id, item_id)
);

create index if not exists thread_items_rank_idx on thread_items (thread_id, rank_score desc);

create table if not exists refresh_state (
  key text primary key,
  last_refreshed_at timestamptz not null default now(),
  using_sample boolean not null default true,
  item_count integer not null default 0,
  note text not null default ''
);
