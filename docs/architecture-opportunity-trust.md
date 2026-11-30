# Architecture Spine: Opportunity Trust & Ingestion Pipeline

**Author:** Winston (System Architect)  
**PRD:** [prd-opportunity-trust.md](file:///home/alan226/Documents/Wayfind/opportunity-hub/docs/prd-opportunity-trust.md)

---

## 1. Ingestion Pipeline Split (Serverless-Safe)

Currently, `GET /api/sync` runs fetching, Gemini enrichment, pruning, and `refreshAllUsers()` inside a single 300s Vercel function. Under the new architecture, the route supports **three bounded phases**:

```mermaid
flowchart LR
    Cron["GitHub Actions\n(.github/workflows/sync.yml)"] --> P1["1. GET /api/sync?phase=fetch&tier=fast|slow"]
    P1 -->|"Upsert raw + changed rows\nCompute source_hash & canonical_key\nDegrade-guarded prune"| DB[("Supabase\nopportunities + sync_runs")]
    Cron --> P2["2. GET /api/sync?phase=enrich&batch_size=10"]
    P2 -->|"Drain rows where\nenrichment_source = 'pending'\n(<= 170s budget)"| Gemini["Gemini Batch API"]
    Gemini -->|"Fetcher-wins merge"| DB
    Cron --> P3["3. GET /api/sync?phase=refresh"]
    P3 -->|"Filter open_to_pakistan != 'no'\nRefresh user_matches"| DB
```

### Phase 1: `phase=fetch` (Target: < 210s)
1. Call `fetchAllSources(tier, sources)` with `Promise.allSettled` and `SOURCE_TIMEOUT_MS = 200_000`.
2. **GDG Checkpointing (`gdg.ts`):** Track `deadlineAt = startedAt + 165_000`. Reserve 110s max for chapter discovery, then fetch event detail pages while `Date.now() < deadlineAt`, pushing each completed `OpportunityInput` into `out` immediately. When the budget expires, log a warning and return `out` (partial success, never throw).
3. **Arbeitnow (`sources/index.ts`):** Call `fetchArbeitnow(4)`.
4. **Kaggle / Curated Dedup:** Pass `hasKaggleKey` to `getCurated()` (or filter `kaggle-comps` out when Kaggle API is configured). Record `skipped_missing_key` in `sync_runs.results` when CLIST or Kaggle keys are absent.
5. **Degrade Guard:** Load the last successful `sync_runs` count per source. If a source returns `0` items or `< 20%` of its last good count (when last good count >= 5), mark `degraded: true` and **skip pruning** for that source.
6. **Cross-Source Deduplication:** Compute `canonical_key` for every item:
   - Primary: normalized canonical URL (lowercase host without `www.`, pathname without trailing slash, strip `utm_*`, `ref`, `fbclid`).
   - Secondary (fallback when URLs differ across platforms, e.g. MLH + Devpost): `sha256(normalize(title) | normalize(organization) | start_day_utc)`.
   - When two items share a `canonical_key`, select the winner by score: `(hasDeadline ? 4 : 0) + (pakistanVerified ? 2 : 0) + (descriptionLength > 400 ? 1 : 0)`. Store all contributing `{ source, external_id, url }` in `raw_sources`.
7. **Field-Diff & `source_hash`:**
   - Compute `source_hash = sha256(title | organization | url | location | is_remote | cost_kind | reward | starts_at | ends_at | deadline | raw_description)`.
   - If `(source, external_id)` exists and `source_hash` is **unchanged**: update `last_seen_at = nowIso` and `updated_at = nowIso` only. Do **not** reset `enrichment_source`.
   - If new or `source_hash` **changed**: upsert all fetcher fields (`title`, `organization`, `url`, `logo_url`, `location`, `is_remote`, `is_free`, `cost_kind`, `reward`, `tags`, `starts_at`, `ends_at`, `deadline`, `deadline_state`, `posted_at`, `category`, `canonical_key`, `open_to_pakistan`, `raw_sources`, `source_hash`, `last_seen_at`) and set `enrichment_source = 'pending'` (storing the deterministic rule-fallback JSON temporarily so the card is immediately renderable even before Phase 2 runs).
8. **Prune:** Only for non-degraded, `ok: true` sources (using 7h fast / 30h slow window or immediate mode).

### Phase 2: `phase=enrich` (Target: < 180s)
1. Query up to `limit` (default 50) rows where `enrichment_source = 'pending'` (ordered by `last_seen_at desc`).
2. Run `enrichOpportunityBatch(items, { batchSize: <= 10, budgetMs: 165_000 })`.
3. **Fetcher-Wins-Over-Gemini Merge:** After Gemini returns structured JSON, force-overwrite any field the fetcher deterministically parsed:
   - Keep DB/fetcher `deadline`, `starts_at`, `ends_at`, `url`, `location`, `cost_kind`, `deadline_state`.
   - Inside structured JSON: if fetcher set `open_to_pakistan` (`yes`/`no`), overwrite Gemini's `eligibility.open_to_pakistan`; if fetcher set `reward`, keep `compensation.amount_text` aligned; if `cost_kind === 'free_to_apply'`, enforce `compensation.is_free_to_apply = true` and do not mark `free_learning`.
4. Persist `description = structuredJson`, `enrichment_source = usedGemini ? 'gemini' : 'rule_fallback'`, and merged `tags`.

### Phase 3: `phase=refresh` (Target: < 120s)
1. Load active opportunities (excluding `open_to_pakistan = 'no'` for "For you" matching).
2. Refresh `user_matches` for onboarded users.

*(Backward compatibility: calling `/api/sync?tier=fast` without `phase=` continues to work by running `fetch` -> bounded `enrich` -> `refresh` if needed, while `.github/workflows/sync.yml` uses the split phases.)*

---

## 2. Database Schema Changes (`supabase/migrations/0007_opportunity_trust.sql`)

```sql
-- Trust, freshness, cost, deadline state, and cross-source dedup columns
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
  add column if not exists raw_sources jsonb not null default '[]'::jsonb;

create index if not exists opportunities_canonical_key_idx
  on public.opportunities (canonical_key) where canonical_key is not null;

create index if not exists opportunities_enrichment_pending_idx
  on public.opportunities (last_seen_at desc) where enrichment_source = 'pending';

create index if not exists opportunities_cat_deadline_idx
  on public.opportunities (category, deadline asc nulls last, posted_at desc nulls last);

create index if not exists opportunities_cost_kind_idx
  on public.opportunities (category, cost_kind);
```

- **RLS:** Unchanged (`opportunities` remains public `SELECT`, service-role write only).
- **Backfill defaults:** Existing rows get `last_seen_at = updated_at`, `cost_kind` backfilled (`jobs`/`internships` -> `'free_to_apply'`, `is_free = false` -> `'paid'`, else `'free_programme'`), and `deadline_state` backfilled (`deadline is not null` -> `'dated'`, `source = 'curated'` -> `'check_source'`, jobs -> `'rolling'`).

---

## 3. DB-Level Category Pagination (`src/lib/queries.ts`)

Instead of `.limit(1500)` with no `ORDER BY`:
- Apply `.eq("category", category)`, active window filters, `f.q`, `f.remote`, and `f.free` (`eq("cost_kind", "free_programme")`) in Postgres.
- Request `{ count: "exact" }` so `total` reflects the true DB count past 1,500.
- For `sort === "deadline"` or `sort === "newest"`, order and `.range(from, to)` directly in Postgres (`order("deadline", { ascending: true, nullsFirst: false })` or `order("posted_at", { ascending: false, nullsFirst: false })`), then score only the 24-item page in-process.
- For `sort === "match"` (requires user profile scoring), fetch active rows ordered deterministically (`deadline asc nulls last, created_at desc`) in 1,000-row pages (or up to a safe cap with exact `count`) so newest/soonest-deadline items are never arbitrarily dropped.
