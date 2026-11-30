# Product Requirements Document: Opportunity Trust & Freshness

**Author:** John (Product Manager)  
**Source Brief:** [opportunity-trust-brief.md](file:///home/alan226/Documents/Wayfind/opportunity-hub/docs/opportunity-trust-brief.md)  
**Target Audience:** Students & early-career tech talent in Pakistan, plus remote roles they can legally take.

---

## Release Strategy & Epic Ordering

1. **Epic A — Freshness & Honesty (Ship First):** Fixes all 13 verified defects in the existing pipeline, database schema, dedup, cost/deadline semantics, and query pagination. Must be deployable and verified independently.
2. **Epic B — Pakistan-Relevant Coverage (After A is Shipped & Reviewed):** Adds only verified official-API / `robots.txt`-allowed sources and closes known fetcher edge cases.
3. **Epic C — Card & Details Presentation (After A & B):** Surfaces trust signals (`source`, `Checked <relative>`, `deadline_state`, `cost_kind`, "What we could not verify", honest `rule_fallback` copy, category empty states) without redesigning the dashboard.

---

## Epic A: Freshness & Honesty

### Story A1: Schema Migration for Trust Columns
**As a** platform engineer, **I want** dedicated Postgres columns for `source_hash`, `last_seen_at`, `cost_kind`, `deadline_state`, `canonical_key`, `enrichment_source`, `open_to_pakistan`, and `raw_sources`, **so that** cards and queries never have to parse JSON blobs for freshness, cost, or eligibility.

**Acceptance Tests (Fail-First):**
- `T-A1.1`: Migration `0007_opportunity_trust.sql` applies cleanly on top of `0006` with `opportunities` RLS unchanged (public `SELECT`, service-role write only).
- `T-A1.2`: `cost_kind` enforces `('free_programme', 'free_to_apply', 'paid', 'unknown')`; `deadline_state` enforces `('dated', 'rolling', 'check_source', 'closed_season')`; `open_to_pakistan` enforces `('yes', 'no', 'unknown')`.

### Story A2: Field-Diff Sync & Fetcher-Wins-Over-Gemini Rule
**As a** student, **I want** updated deadlines, titles, prizes, URLs, and locations from a source to appear on Wayfind after the next sync, **so that** I never act on a stale snapshot.

**Acceptance Tests (Fail-First):**
- `T-A2.1`: Given an existing DB row with `source_hash = H1`, when a sync fetches the same `(source, external_id)` with a changed deadline (producing `H2 != H1`), the DB row updates `deadline`, `last_seen_at`, and `source_hash = H2`, and queues re-enrichment.
- `T-A2.2`: Given an existing DB row whose fetched `source_hash` equals the stored `source_hash`, Gemini is **not** called (`geminiApiCalls === 0`), `description` is preserved, and only `last_seen_at` (and `updated_at`) is updated.
- `T-A2.3`: When Gemini returns a `deadline`, `url`, `reward`, `location`, or `open_to_pakistan` value that conflicts with a fetcher-parsed value, the fetcher's value wins and Gemini only fills `unknown`/`null` gaps.

### Story A3: Split Sync into Bounded Phases (`fetch`, `enrich`, `refresh`)
**As an** operator, **I want** fetching, Gemini enrichment, and user match refresh to run in separate HTTP phases, **so that** a slow source or Gemini batch never triggers the 300s Vercel serverless timeout.

**Acceptance Tests (Fail-First):**
- `T-A3.1`: `GET /api/sync?phase=fetch` fetches sources, upserts raw/changed rows with `enrichment_source = 'pending'` (or rule fallback), updates `last_seen_at`, and returns within budget without calling Gemini.
- `T-A3.2`: `GET /api/sync?phase=enrich` drains up to `batchSize <= 10` pending/changed rows per Gemini call within a bounded time budget (`<= 170s`) and saves each batch progressively.
- `T-A3.3`: `.github/workflows/sync.yml` invokes `phase=fetch`, `phase=enrich`, and `phase=refresh` as separate `curl` steps with retries; a fetch timeout on one source does not discard rows parsed by other sources.

### Story A4: GDG Checkpointing & Partial Return
**As a** student in Pakistan, **I want** GDG Pakistan events already fetched to be preserved even if the crawl hits its time budget, **so that** a slow GDG run does not return 0 events.

**Acceptance Tests (Fail-First):**
- `T-A4.1`: Given 10 chapters and a tight time budget where only 4 chapters + their event detail pages complete before the budget expires, `fetchGdgPakistan()` returns the events from those 4 chapters instead of throwing a timeout error.
- `T-A4.2`: `gdg.ts` continues to respect `Crawl-delay` via `politeText` and never calls `/api/` or `/gql/`.

### Story A5: Degraded-Source Pruning Guard & Arbeitnow 4 Pages
**As an** operator, **I want** empty or drastically shrunken source fetches to be flagged `degraded` and skipped from pruning, **so that** a transient upstream outage never wipes all listings for a source.

**Acceptance Tests (Fail-First):**
- `T-A5.1`: Given a source whose last successful `sync_runs` count was 50, when a fetch returns `0` items or `< 10` items (`< 20%`), the source result is marked `degraded: true` and **0 rows** are pruned for that source.
- `T-A5.2`: `SOURCES.arbeitnow` calls `fetchArbeitnow(4)` (4 pages with 1s pause and `isTechRole` filter).

### Story A6: Explicit `cost_kind` & Honest Free Filter
**As a** student, **I want** paid jobs to be labelled `free_to_apply` instead of `free_programme`, **so that** the "Free only" filter does not flood me with regular job listings.

**Acceptance Tests (Fail-First):**
- `T-A6.1`: Remotive and Arbeitnow jobs are stored with `cost_kind = 'free_to_apply'`.
- `T-A6.2`: Free courses/hackathons/scholarships are stored with `cost_kind = 'free_programme'`; paid items with `'paid'`.
- `T-A6.3`: `listCategory(..., { free: true })` queries `cost_kind = 'free_programme'` — a Remotive job is excluded and a free MS Learn course is included.

### Story A7: Cross-Source Deduplication
**As a** student, **I want** identical opportunities from multiple sources to collapse into a single card, **so that** I don't see duplicates.

**Acceptance Tests (Fail-First):**
- `T-A7.1`: Two incoming fixtures with the same canonical URL (ignoring `utm_*`, trailing slash, `www.`) or same `normalize(title) + normalize(organization) + start_day` produce the same `canonical_key`.
- `T-A7.2`: When collapsed, the richer record wins (has deadline > longer real description > verified Pakistan location) and both `(source, external_id)` references are preserved in `raw_sources`.

### Story A8: Curated `deadline_state`, ICPC Topi URL, DAAD RISE & Kaggle Dedup
**As a** student, **I want** undated curated scholarships/events to say *"Deadline not listed — confirm on the official page"*, DAAD RISE to be flagged `open_to_pakistan = 'no'`, and Kaggle not to appear twice when the API key is active.

**Acceptance Tests (Fail-First):**
- `T-A8.1`: Curated `chevening` fixture produces `deadline_state = 'check_source'` and `opportunityTiming` status is never `"Open now"` (renders `"Check source"` / `"Deadline not listed — confirm on the official page"`).
- `T-A8.2`: Curated `icpc-asia-topi` links to `https://icpc.global/regionals/finder` (no hardcoded `2026`) and notes that the edition year is unverified.
- `T-A8.3`: Curated `daad-rise` has `open_to_pakistan = 'no'`.
- `T-A8.4`: When `KAGGLE_API_TOKEN` (or `KAGGLE_USERNAME`+`KAGGLE_KEY`) is set, `getCurated()` omits `kaggle-comps`. When CLIST/Kaggle keys are unset, `sync_runs` logs a single structured `skipped_missing_key` note and no placeholder cards are created.

### Story A9: `listCategory` DB-Level Pagination & `open_to_pakistan` Filtering
**As a** student, **I want** category pages to sort and paginate in Postgres without a 1,500-row silent truncation, and "For you" to exclude `open_to_pakistan = 'no'`.

**Acceptance Tests (Fail-First):**
- `T-A9.1`: Given 1,600+ active rows in a category, `listCategory` with `sort: "deadline"` or `sort: "newest"` returns accurate `total` (> 1,500) and never drops the newest or soonest-deadline item.
- `T-A9.2`: An opportunity with `open_to_pakistan = 'no'` is excluded from `getTopMatches` / `refreshMatchesForUser` ("For you"), while remaining visible (with its `Not eligible` / `Restricted region` badge) on its category page.

---

## Epic B: Pakistan-Relevant Coverage (After Epic A is Shipped & Reviewed)

> **Authoritative Delta:** See [prd-epic-b-coverage.md](file:///home/alan226/Documents/Wayfind/opportunity-hub/.worktrees/epic-a-trust/docs/prd-epic-b-coverage.md) (2026-11-27) for the ordered B1–B5 stories, verified endpoints/allow-rules, fail-first acceptance tests, and per-category coverage targets.

> **Rule:** Every new source requires a written `robots.txt` + ToS check in the PR, `polite.ts`/`http.ts` with `WayfindBot`, `isTechRole`/`isTechTopic` filtering, contract tests with mocked fixtures, and registration in `SOURCES`, `TIERS`, and `SOURCE_CATEGORIES`.

### Story B1: Remotive Category Filters & MS Learn Role Expansion
- **Endpoint & Allow-Rule:** `https://remotive.com/api/remote-jobs?category=software-dev` (plus `data`, `devops`) — official public Remotive API (`http.ts`, link-back required). `https://learn.microsoft.com/api/catalog/?type=learningPaths&locale=en-us` — official Microsoft Learn Catalog API (`robots: false`).
- **Acceptance Test:** Contract test with fixture JSON verifies tech-only filtering, `cost_kind = 'free_to_apply'` for Remotive, and expanded MS Learn role mapping without exceeding `MAX_PATHS` bounds.

### Story B2: Evaluate & Add Approved Remote Job APIs (Himalayas, Jobicy, Remote OK)
- **Endpoints & Allow-Rules:**
  - Himalayas: `https://himalayas.app/jobs/api?limit=50&offset=0` (official public API; verify `robots.txt` in PR).
  - Jobicy: `https://jobicy.com/api/v2/remote-jobs?count=50` (official public API v2; verify attribution & `robots.txt` in PR).
  - Remote OK: `https://remoteok.com/api` (public JSON API; verify `robots.txt` & link-back ToS in PR).
- **Acceptance Test:** Each added source has a fixture-based contract test verifying `isTechRole`, `cost_kind = 'free_to_apply'`, and `open_to_pakistan` extraction (`yes`/`no`/`unknown`). Zero live network in unit tests.

### Story B3: Harden Existing Fetchers & Edge Cases
- **Scope:**
  - `unstop.ts`: Add unit tests for false friends (*"open to all college years"*, *"founders worldwide"*) ensuring `statesWorldwideEligibility` returns `false`.
  - `devpost.ts`: Keep Cloudflare-free listing JSON only and preserve the Official Rules disclaimer.
  - `mlh.ts`: Fail closed if `props.upcomingEvents` is missing; never call `/v4` or `/graphql`.
  - `contests.ts`: Label Codeforces/CLIST language tags as *"Typical languages"* rather than API-returned requirements.
  - `pakistan.ts`: Expand Pakistani cities safely while keeping `Hyderabad` Pakistan-only when `Pakistan`/`PK` is present.
- **Acceptance Test:** Unit tests pass for all 5 source modules with zero live network calls.

---

## Epic C: Card & Details Presentation (After Epic A & B)

### Story C1: Trust Signals on Opportunity Card
- **Scope:** `opportunity-card.tsx`, `opportunity-facts.ts`.
- **Acceptance Test:** Card displays organization, title, up to 3 structured highlights, PKT schedule (or explicit `deadline_state` label), `cost_kind` chip (no "Free" chip on paid jobs), source label, and `"Checked <relative time>"` from `last_seen_at`.

### Story C2: Honest Details Sheet & Category Empty States
- **Scope:** `insight-sheet.tsx`, `empty-state.tsx`, category page.
- **Acceptance Test:**
  - Details sheet shows Eligibility, Requirements, Compensation, and *"What we could not verify"*, omitting empty sections.
  - When `enrichment_source === 'rule_fallback'`, no wording implies AI verified the listing.
  - Category empty states name the feeding sources for that tab and state that the last sync found nothing open.
  - Map button appears only for real in-person venues (`!is_remote` and valid place).
