-- Expand source kinds to include YouTube videos and LinkedIn posts.
alter table sources drop constraint if exists sources_kind_check;
alter table sources add constraint sources_kind_check
  check (kind in ('news', 'blog', 'youtube', 'linkedin'));
