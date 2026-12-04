-- Tag-wide search: each post keeps its publisher, its kind, and the tags whose search found it.
alter table items add column if not exists publisher text;
alter table items add column if not exists kind text;

create table if not exists item_tags (
  item_id text not null references items (id) on delete cascade,
  tag text not null,
  primary key (item_id, tag)
);

create index if not exists item_tags_tag_idx on item_tags (tag);

-- How far each search channel has covered each tag. A backfill cut short resumes from here.
create table if not exists tag_sweeps (
  tag text not null,
  channel text not null,
  covered_through timestamptz not null,
  primary key (tag, channel)
);

-- YouTube search.list calls spent per Pacific day, against the 100-a-day quota.
create table if not exists youtube_quota (
  day text primary key,
  searches integer not null default 0
);
