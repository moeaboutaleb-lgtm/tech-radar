create table if not exists purpose_scores (
  fingerprint text not null,
  instruction_version text not null,
  model_id text not null,
  cache_space text not null,
  score double precision not null,
  similarity double precision,
  neighbor_fingerprint text,
  embedding jsonb not null,
  created_at timestamptz not null default now(),
  primary key (fingerprint, instruction_version, model_id, cache_space)
);
