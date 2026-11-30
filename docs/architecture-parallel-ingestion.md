# Architecture Spine: Parallel Ingestion, Checkpointing & Sitemap Discovery

**Author:** Winston (System Architect)  
**UX Review:** Sally (UX Designer, Section G)  
**Date:** 2026-11-27  
**PRD Delta:** [prd-epic-b-coverage.md](file:///home/alan226/Documents/Wayfind/opportunity-hub/.worktrees/epic-a-trust/docs/prd-epic-b-coverage.md)  
**Source Audit:** [epic-b-source-audit.md](file:///home/alan226/Documents/Wayfind/opportunity-hub/.worktrees/epic-a-trust/docs/epic-b-source-audit.md)  
**Baseline Spine:** [architecture-opportunity-trust.md](file:///home/alan226/Documents/Wayfind/opportunity-hub/.worktrees/epic-a-trust/docs/architecture-opportunity-trust.md)

---

## Architecture Overview

```mermaid
flowchart TD
    GHA["GitHub Actions (.github/workflows/sync.yml)"]
    GHA --> FF["Job: fetch-fast\nGET /api/sync?phase=fetch&tier=fast"]
    GHA --> FS["Job: fetch-slow\nGET /api/sync?phase=fetch&tier=slow"]

    subgraph FetchRoute["/api/sync?phase=fetch (Route Budget <= 240s inside 300s)"]
        Pool["Bounded Source Worker Pool\n(concurrency = 5)"]
        Pace["Per-Domain Pacer (polite.ts::paceHost)\n1 in-flight/host + gapMs"]
        Sitemap["Sitemap Discovery (sitemap.ts)\nallow-list + seen_urls + <=200/run"]
        Pool --> Pace
        Pool --> Sitemap
        Sitemap --> Pace
    end

    FF --> FetchRoute
    FS --> FetchRoute

    FetchRoute -->|"Upsert rows + cursor\nSkip prune on partial/degraded"| DB[("Supabase Postgres\nopportunities\nsync_checkpoints\nseen_urls\nsync_runs")]
    FF --> Enrich["Job: enrich (needs: fetch-fast, fetch-slow; if: always())\nGET /api/sync?phase=enrich&batch_size=10"]
    FS --> Enrich
    Enrich --> DB
    Enrich --> Refresh["Job: refresh (needs: enrich)\nGET /api/sync?phase=refresh"]
    Refresh --> DB
```

---

## A. Parallel Fetch Inside `/api/sync?phase=fetch`

### 1. Bounded Worker Pool (`src/lib/sources/pool.ts`)
- Replace unbounded `Promise.allSettled(entries.map(...))` with a deterministic bounded worker pool: `runWorkerPool(tasks, concurrency = 5)` (configurable `4–6`, clamped to `[1, 8]`).
- Each worker pulls the next source task only if `Date.now() < routeDeadlineAt`.
- If the route budget expires before a queued source starts, that source is marked `{ ok: true, skippedReason: "route_budget_deferred", partial: true }` and **not pruned**, leaving its existing rows and previous checkpoint untouched for the next run.

### 2. Per-Domain Serialization Policy (`polite.ts` + `http.ts`)
- **Decision:** **Strict one in-flight request per domain + fixed minimum gap (`gapMs`)**, implemented by exporting `paceHost(host, gapMs, run)` from `src/lib/sources/polite.ts` (generalizing the existing `hostQueue` / `lastHit` promise chain).
- **Trade-off chosen:** One in-flight request per host + gap is simple, deterministic, and prevents accidental burst `429`s when multiple pages or sitemap detail fetches run concurrently, while still giving full 5x concurrency *across different domains* (e.g., Arbeitnow + Himalayas + Jobicy + Devpost + Unstop running simultaneously).
- **Default gaps:**
  - Scraped/sitemap hosts (`politeText` / `politeJSON`): `Math.max(2_000, robots.crawlDelayMs ?? 0)` (respecting `Crawl-delay: 2` on `gdg.community.dev`, `Crawl-delay: 1` on `remoteok.com` -> floored to 2s or explicit API gap).
  - Official paginated APIs via `http.ts` (`getJSON`): `paceHost(host, 1_000)` (honors Arbeitnow's 1s pause and prevents burst spikes on Himalayas/Jobicy).

### 3. Independent Route & Per-Source Budgets + Resumable Checkpoints
- **Route T-buffer:** `ROUTE_FETCH_BUDGET_MS = 240_000` (leaves 60s headroom inside Vercel's `maxDuration = 300s` for DB upserts, cross-source duplicate cleanup, pruning, and `sync_checkpoints` writes).
- **Per-source budget:** `effectiveBudgetMs = Math.min(sourceConfig.budgetMs ?? 150_000, Math.max(5_000, routeDeadlineAt - Date.now()))`.
- **Fetcher contract (`SourceFetchContext` & `SourceFetchOutput`):**
  ```ts
  export type SourceFetchContext = {
    cursor: string | null;
    budgetMs: number;
    deadlineAt: number;
    seenUrls?: Set<string>;
  };

  export type SourceFetchOutput = {
    items: OpportunityInput[];
    nextCursor: string | null; // null = source completed full pass
    partial?: boolean;         // true = budget hit; do NOT prune this source
    seenUrls?: Array<{ url: string; status: string }>;
  };
  ```
- **Checkpoint lifecycle in `syncFetchPhase`:**
  1. Load existing `sync_checkpoints` rows for the requested tier's sources (`phase = 'fetch'`).
  2. Pass each source's saved `cursor` (if any) into its fetcher.
  3. On completion (`ok: true`, `!partial`, `nextCursor === null`): upsert `sync_checkpoints` with `cursor = null`, `last_success_at = nowIso`, and `last_good_count = count` (when `!degraded && count > 0`). Normal degrade-guarded pruning runs.
  4. On partial/budget expiry (`ok: true`, `partial: true` or `nextCursor !== null`): persist all rows fetched so far, upsert `sync_checkpoints` with `cursor = nextCursor` (preserving `last_success_at` and `last_good_count`), and **skip pruning** so rows not yet reached are never deleted.
  5. On source error (`ok: false`): preserve previous `sync_checkpoints` row unchanged and **skip pruning**.
- **Tier independence:** `fast` and `slow` tiers contain disjoint `source_id` sets and key `sync_checkpoints` by `(source_id, phase)`, so they can be invoked concurrently and resume independently without lock contention.

---

## B. `sitemap.xml` Discovery (Robots-Allowed Paths Only)

Reusable module: `src/lib/sources/sitemap.ts`.

### Discovery Pipeline
1. **Index fetch:** Fetch `indexUrl` via `politeText` (automatically validates `robots.txt` for `WayfindBot/1.0` and enforces `Crawl-delay`).
2. **Child sitemap allow-list:** Extract `<loc>` entries via `sitemapLocs(xml)` and keep **only** child sitemaps matching `childSitemapPattern` (e.g., for GDG: `^https://gdg\.community\.dev/sitemap-events-(\d{4})-(\d{2})\.xml$` restricted to current month through `+3` months). Ignore `sitemap-forums.xml`, `sitemap-posts-*.xml`, and past years.
3. **URL prefix allow-list & source filter:** From each allowed child sitemap, extract `<loc>` URLs and keep only those matching:
   - `urlPrefixAllowList` (e.g., `["https://gdg.community.dev/events/details/"]`)
   - `urlFilter` (e.g., strict word-bounded Pakistan city/campus chapter slugs for GDG, rejecting false positives like `parnaiba`).
4. **Robots & Cloudflare safety:** Every child sitemap and detail URL passes through `politeText`. `DisallowedError` (robots-blocked) and `BlockedError` (Cloudflare / 403 / 429) are caught per URL, logged, recorded in `seen_urls` (`last_status = 'disallowed' | 'blocked'`), and skipped without aborting the source. Never follow a sitemap into a Cloudflare-blocked host (`*.devpost.com`, `jobicy.com` HTML, `nascon.com.pk`).
5. **`seen_urls` deduplication:**
   - Compute `url_hash = sha256(canonicalizeUrl(url)).slice(0, 32)`.
   - Load recent `seen_urls` for `source_id` (`last_seen_at > now() - interval '24 hours'` for `ok`, `'7 days'` for `past_or_irrelevant` / `disallowed`).
   - Skip already-seen URLs unless past TTL; upsert newly processed URLs back to `seen_urls` after the fetch.
6. **Hard per-run cap:** Cap discovered detail fetches at `MAX_SITEMAP_URLS_PER_RUN = 200` per source per invocation, bounded by `deadlineAt`. Remaining unseen URLs carry over to the next run via `sync_checkpoints.cursor` (offset/last-URL cursor).
7. **Mapper discipline:** Discovered URLs **always** pass into the source's existing typed mapper (e.g., `gdg.ts::eventDetails()` reading `__NEXT_DATA__` / JSON-LD). No generic HTML scraper is introduced.

---

## C. Per-Source Fetch Strategies

| Source Family | Strategy | Politeness & Failure Semantics |
|---|---|---|
| **Arbeitnow** (`arbeitnow`) | Paginated JSON API (`page=1..4`) with cursor resume (`page:N`). Fetches sequentially per host through `paceHost("www.arbeitnow.com", 1_000)` while running in parallel with all other domains. | 1s pause honored; first-page error throws; later-page error or budget expiry returns partial rows + `nextCursor = page:N` and skips prune. |
| **Himalayas** (`himalayas`, B3.1) | Cursor-paginated JSON API (`?limit=20&cursor=...`, up to `MAX_PAGES = 15` = 300 jobs/run) through `paceHost("himalayas.app", 1_000)`. Resumes from `sync_checkpoints.cursor` if budget expires. | Exact `applicationLink` preserved; `locationRestrictions` mapped to `open_to_pakistan`; `cost_kind = 'free_to_apply'`. |
| **Jobicy** (`jobicy`, B3.1) | Cursor-paginated JSON API v2 (`?count=50&cursor=...`, `robots: false`) through `paceHost("jobicy.com", 1_000)`. Never fetches Jobicy HTML. | Fast tier 6h cadence stays well below 1x/hour ToS limit; `jobGeo` mapped via `inferOpenToPakistanFromLocation`. |
| **Remote OK** (`remoteok`, B3.1) | Single-call JSON API (`https://remoteok.com/api`) through `paceHost("remoteok.com", 2_000)`. | Followed backlink to Remote OK URL; respects `ai-train=no` (never train models). |
| **Remotive** (`remotive`) | Single-call JSON API (`https://remotive.com/api/remote-jobs`). No category fan-out (audit proved free tier returns identical 17-job slice). | Stays under 4 calls/day ToS limit. |
| **GDG Pakistan** (`gdg`, B2) | Primary: Sitemap discovery (`sitemap.xml` -> `sitemap-events-YYYY-MM.xml` for current + next 3 months) -> strict Pakistan slug filter -> `seen_urls` dedup -> `eventDetails()` detail pages serialized via `politeText` (`Crawl-delay: 2`), checkpointing after every successful detail page (`nextCursor = idx:N`). | Timeout returns partial checkpointed events (never throws away collected events); `BlockedError` stops host immediately; never calls `/api/` or `/gql/`. |
| **Devpost / Unstop / MLH / Codeforces / CLIST / Kaggle** | Keep existing fetch & fail-closed semantics unchanged; parallel worker pool executes them concurrently across their separate domains. | MLH still throws if `props.upcomingEvents` disappears; Devpost stays listing JSON only; Unstop keeps strict worldwide filter; CLIST/Kaggle remain key-gated no-ops. |
| **MS Learn** (`mslearn`) | Single-call official Catalog API (`robots: false`, expanded `ROLES`, `MAX_PATHS = 360`). | Runs concurrently in `slow` tier alongside MLH, GDG, and Curated. |

---

## D. GitHub Actions (`.github/workflows/sync.yml`)

Split into 4 explicit jobs so fast and slow fetches run concurrently without blocking each other and without risking a 300s route timeout:

```yaml
jobs:
  fetch-fast:
    runs-on: ubuntu-latest
    timeout-minutes: 8
    # curl --max-time 260 (2 retries, 20s backoff) -> GET /api/sync?phase=fetch&tier=fast

  fetch-slow:
    runs-on: ubuntu-latest
    timeout-minutes: 8
    # curl --max-time 260 (2 retries, 20s backoff) -> GET /api/sync?phase=fetch&tier=slow

  enrich:
    needs: [fetch-fast, fetch-slow]
    if: always() && (needs.fetch-fast.result == 'success' || needs.fetch-slow.result == 'success' || github.event_name == 'workflow_dispatch')
    runs-on: ubuntu-latest
    timeout-minutes: 8
    # curl --max-time 260 (2 retries) -> GET /api/sync?phase=enrich&batch_size=10&limit=50

  refresh:
    needs: [enrich]
    if: always() && needs.enrich.result != 'cancelled'
    runs-on: ubuntu-latest
    timeout-minutes: 6
    # curl --max-time 200 (2 retries) -> GET /api/sync?phase=refresh
```

- **Safety invariant:** A failed `fetch-fast` or `fetch-slow` job exits non-zero for alerting, never triggers row deletion, and never prevents the other tier's ingested rows from being enriched and matched.
- **Schedule routing:** Fast cron (`15 */6 * * *`) runs `fetch-fast` -> `enrich` -> `refresh`; slow cron (`45 3,15 * * *`) runs `fetch-slow` -> `enrich` -> `refresh`; `workflow_dispatch` with `tier=all` runs `fetch-fast` and `fetch-slow` in parallel -> `enrich` -> `refresh`.

---

## E. Schema Additions (`supabase/migrations/0008_parallel_ingestion_and_sitemaps.sql`)

Keeps every `0007_opportunity_trust.sql` column and index intact. RLS stays unchanged (`opportunities`: public `SELECT`, service-role write; `sync_checkpoints` & `seen_urls`: RLS enabled with no public policy so only service-role reads/writes).

```sql
-- Resumable per-source ingestion checkpoints & plausible-count baselines (Epic B)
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

-- Sitemap / detail-page URL deduplication cache (Epic B2)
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
```

- **Degrade guard integration:** `syncFetchPhase` reads `last_good_count` from `sync_checkpoints` first, falling back to `sync_runs` history and then current DB row count — giving every source a durable baseline even after old `sync_runs` rows roll off.

---

## F. Backward Compatibility & Rollout Flag

- `syncFetchPhase` accepts `parallel?: boolean` (and `/api/sync?phase=fetch&parallel=false` or env `SYNC_PARALLEL=false`).
- Legacy `fetchAllSourcesSequential` (original `Promise.allSettled` behavior without checkpoints) remains intact behind `parallel === false` so operators can roll back immediately without a redeploy.
- Existing `SourceFetcher` functions returning `Promise<OpportunityInput[]>` are wrapped automatically by an adapter (`normalizeFetcherOutput`) into `SourceFetchOutput { items, nextCursor: null, partial: false }`, so un-migrated sources continue working with zero breakage.
- Parallel worker pool + checkpoints become the default (`parallel = true`) only after all B1 contract tests (`T-B1.1`–`T-B1.3`) pass.

---

## G. UX Trust State Review for New Sources — Sally (UX Designer)

**Constraint:** No dashboard, landing, or card layout redesign. Audit only whether the new Epic B sources introduce trust states not yet covered by [ux-trust-card-spec.md](file:///home/alan226/Documents/Wayfind/opportunity-hub/.worktrees/epic-a-trust/docs/ux-trust-card-spec.md).

1. **Human Source Labels (`SOURCE_LABELS` in `opportunity-facts.ts`):**
   - Add exact display labels for new sources: `himalayas: "Himalayas"`, `jobicy: "Jobicy"`, `remoteok: "Remote OK"`.
   - For curated `opendata.com.pk` research entries, display `organization: "Open Data Pakistan (opendata.com.pk)"` alongside `Curated` so students see the real provenance immediately.
2. **Outbound Link Attribution Compliance (ToS-Critical):**
   - Remote OK explicitly requires a **followed** link (`rel="noopener noreferrer"`, **no** `nofollow`) pointing back to the Remote OK job URL. Verify `OpportunityCard` and `InsightSheet` outbound `<a>` links do not add `nofollow`.
   - Himalayas requires using `applicationLink` unchanged and displaying `"Himalayas"` as the source label.
   - Jobicy requires displaying `"Jobicy"` and linking directly to the Jobicy job URL.
3. **Honest Eligibility State (`open_to_pakistan === "unknown"`):**
   - When a remote job from Himalayas, Jobicy, or Remote OK says only `"Remote"` with no country/worldwide statement, `open_to_pakistan` stays `"unknown"`: the card shows **no** green `"Eligible"` country claim, and `InsightSheet` surfaces `"Country / Pakistan eligibility not stated by source"` under *"What we could not verify"* (implemented cleanly in Epic C; data contract honored now in Epic B).
4. **Curated & Open-Data Research Honesty:**
   - All new Pakistan curated entries (`Ignite`, `NIC`, `HEC`, `NASCON`, `CodePK`, `opendata.com.pk`) use `deadline_state = 'check_source'`, rendering `"Deadline not listed — confirm on the official page"` (never `"Open now"`).
   - `opendata.com.pk` entries live strictly in `research` with reward `"Open public dataset"` (never `"Grant"` or `"Scholarship"`).
