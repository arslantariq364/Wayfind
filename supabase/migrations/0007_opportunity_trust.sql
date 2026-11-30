-- Opportunity Trust & Freshness columns (Epic A)
-- Keeps RLS unchanged: public read on opportunities, service role writes only.

alter table public.opportunities
  add column if not exists source_hash text,
  add column if not exists last_seen_at timestamptz not null default now(),
  add column if not exists cost_kind text not null default 'unknown'
    check (cost_kind in ('free_programme', 'free_to_apply', 'paid', 'unknown')),
  add column if not exists deadline_state text not null default 'check_source'
    check (deadline_state in ('dated', 'rolling', 'check_source', 'closed_season')),
  add column if not exists canonical_key text,
  add column if not exists enrichment_source text not null default 'rule_fallback'
    check (enrichment_source in ('pending', 'gemini', 'rule_fallback')),
  add column if not exists open_to_pakistan text not null default 'unknown'
    check (open_to_pakistan in ('yes', 'no', 'unknown')),
  add column if not exists raw_sources jsonb not null default '[]'::jsonb,
  add column if not exists source_description text,
  add column if not exists dedupe_keys text[] not null default '{}';

-- Backfill existing rows safely
update public.opportunities
set
  last_seen_at = coalesce(updated_at, created_at, now()),
  cost_kind = case
    when category in ('jobs', 'internships') or source in ('remotive', 'arbeitnow') then 'free_to_apply'
    when is_free = false then 'paid'
    else 'free_programme'
  end,
  deadline_state = case
    when deadline is not null or ends_at is not null then 'dated'
    when category in ('jobs', 'internships') or source in ('remotive', 'arbeitnow') then 'rolling'
    else 'check_source'
  end
where source_hash is null;

create index if not exists opportunities_canonical_key_idx
  on public.opportunities (canonical_key) where canonical_key is not null;

create index if not exists opportunities_enrichment_pending_idx
  on public.opportunities (last_seen_at desc) where enrichment_source = 'pending';

create index if not exists opportunities_cat_deadline_idx
  on public.opportunities (category, deadline asc nulls last, posted_at desc nulls last);

create index if not exists opportunities_cost_kind_idx
  on public.opportunities (category, cost_kind);

create index if not exists opportunities_dedupe_keys_gin_idx
  on public.opportunities using gin (dedupe_keys);
