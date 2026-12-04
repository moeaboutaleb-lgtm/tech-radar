-- Tag-wide search: each post keeps its publisher, its kind, and the tags whose search found it.
alter table items add column if not exists publisher text;
alter table items add column if not exists kind text;

create table if not exists item_tags (
  item_id text not null references items (id) on delete cascade,
  tag text not null,
  primary key (item_id, tag)
);

create index if not exists item_tags_tag_idx on item_tags (tag);

create table if not exists tag_sweeps (
  tag text primary key,
  swept_at timestamptz not null
);
