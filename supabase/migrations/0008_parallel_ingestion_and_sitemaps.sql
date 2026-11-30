-- Resumable per-source ingestion checkpoints & sitemap URL dedup cache (Epic B)
-- Keeps existing 0007 columns/RLS intact: sync_checkpoints & seen_urls are service-role only.

create table if not exists public.sync_checkpoints (
  source_id text not null,
  phase text not null default 'fetch' check (phase in ('fetch', 'enrich', 'refresh')),
  cursor text,
  last_success_at timestamptz,
  last_good_count integer not null default 0 check (last_good_count >= 0),
  updated_at timestamptz not null default now(),
  primary key (source_id, phase)
);

alter table public.sync_checkpoints enable row level security;

create table if not exists public.seen_urls (
  source_id text not null,
  url_hash text not null,
  canonical_url text not null,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  last_status text not null default 'ok'
    check (last_status in ('ok', 'past_or_irrelevant', 'disallowed', 'blocked', 'error')),
  primary key (source_id, url_hash)
);

alter table public.seen_urls enable row level security;

create index if not exists seen_urls_source_last_seen_idx
  on public.seen_urls (source_id, last_seen_at desc);

grant all on table public.sync_checkpoints to service_role;
grant all on table public.seen_urls to service_role;
