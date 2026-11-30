# Ordered Implementation Backlog — Phase 3 (Sofia, Product Owner)

Amelia can ship **Epic A** end-to-end without waiting for Epic B or Epic C, and inside **Epic B**, **Story B1** ships independently before B2–B5.

---

## Epic A — Freshness & Honesty (Shipped on `feat/epic-a-freshness-honesty`)

1. **A1 — Schema & Types:** `supabase/migrations/0007_opportunity_trust.sql` + `src/lib/types.ts`.
2. **A2 — Deterministic Field Helpers & Tests (TDD):** `src/lib/opportunity-trust.ts`.
3. **A3 — Fetcher Fixes:** `gdg.ts`, `sources/index.ts` (`fetchArbeitnow(4)`), `curated.ts`, `remotive.ts`, `arbeitnow.ts`, `contests.ts`, `util.ts`.
4. **A4 — `sync.ts` Diff, Dedup, Degrade Guard & Split Phases:** `syncFetchPhase` / `syncEnrichPhase` / `refreshAllUsers`, `/api/sync`, `.github/workflows/sync.yml`.
5. **A5 — Query & Timing Honesty:** `queries.ts`, `agent/tools.ts`, `opportunity-facts.ts`, `opportunity-card.tsx`.
6. **A6 — Epic A Verification & Code Review:** 51/51 tests, lint, build, code review passed.

---

## Epic B — Coverage, Parallel Ingestion & Pakistan Ecosystem (Ordered Tickets)

### B1 — Parallel Ingestion, Per-Domain Pacing & Resumable Checkpointing *(Ship First; No Dependency on B2/B3)*
- **Files:** `supabase/migrations/0008_parallel_ingestion_and_sitemaps.sql`, `src/lib/sources/polite.ts`, `src/lib/sources/http.ts`, `src/lib/sources/pool.ts`, `src/lib/sources/arbeitnow.ts`, `src/lib/sources/index.ts`, `src/lib/sync.ts`, `src/app/api/sync/route.ts`, `.github/workflows/sync.yml`.
- **Fail-First Contract Tests (`tests/parallel-ingestion.test.ts`):**
  - `T-B1.1`: `runWorkerPool` executes tasks concurrently up to cap `<= 5`; `paceHost` serializes same-host requests with `>= gapMs` while running distinct hosts in parallel.
  - `T-B1.2`: `fetchArbeitnowWithCheckpoint` & `syncFetchPhase` persist cursor (`page:N`) on mid-source budget expiry, skip pruning for partial sources, and resume cleanly from cursor on next run without duplicate rows.
  - `T-B1.3`: Route T-buffer (`240s`) defers queued sources without pruning; `fast`/`slow` tiers remain independent; `parallel=false` legacy fallback passes; `sync_checkpoints.last_good_count` supplies degrade guard baseline.
- **ToS/Robots Evidence:** Preserves all 11 existing registered source allow-rules verified on `2026-11-27` in [epic-b-source-audit.md](file:///home/alan226/Documents/Wayfind/opportunity-hub/.worktrees/epic-a-trust/docs/epic-b-source-audit.md).

### B2 — Sitemap Discovery Engine & GDG Pakistan Event Sitemaps *(Depends on B1 `seen_urls` + `sync_checkpoints`)*
- **Files:** `src/lib/sources/sitemap.ts`, `src/lib/sources/gdg.ts`, `src/lib/sync.ts`.
- **Fail-First Contract Tests (`tests/sitemap-and-gdg.test.ts`):**
  - `T-B2.1`: Parses fixture `sitemap.xml`, follows only allow-listed `sitemap-events-YYYY-MM.xml`, skips disallowed `/api/` & `/gql/`, skips `BlockedError`, enforces `<= 200` URL cap.
  - `T-B2.2`: Skips URLs in `seen_urls` within TTL; rejects false-positive slug (`gdg-parnaiba`) while accepting Pakistan city/campus slugs (`gdg-cloud-lahore`, `gdg-peshawar`).
  - `T-B2.3`: Preserves partial checkpointed events when GDG budget expires mid-run.
- **ToS/Robots Evidence:** `https://gdg.community.dev/robots.txt` (`HTTP 200`, `2026-11-27`) explicitly allows `/sitemap.xml`, `/sitemap-events-*.xml`, and `/events/details/*` for `WayfindBot/1.0` with `Crawl-delay: 2`; disallows `/api/` and `/gql/`.

### B3.1 — Remote Job APIs: Himalayas, Jobicy & Remote OK *(1 PR per source family; depends on B1 pacing)*
- **Files:** `src/lib/sources/himalayas.ts`, `src/lib/sources/jobicy.ts`, `src/lib/sources/remoteok.ts`, `src/lib/sources/index.ts`, `src/lib/source-categories.ts`, `src/lib/opportunity-facts.ts`, `src/lib/opportunity-trust.ts`, `src/lib/sync.ts`.
- **Fail-First Contract Tests (`tests/remote-job-sources.test.ts`):**
  - `T-B3.1a`: Recorded JSON fixtures map tech roles via `isTechRole`, drop non-tech titles, set `cost_kind = 'free_to_apply'`.
  - `T-B3.1b`: `locationRestrictions` / `jobGeo` / `location` map accurately to `open_to_pakistan` (`yes` / `no` / `unknown`, never inventing `yes` for bare `"Remote"`).
  - `T-B3.1c`: Himalayas preserves `applicationLink`; Remote OK preserves followed Remote OK `url` (no `nofollow`); canonical URLs dedupe across sources.
- **ToS/Robots Evidence (`2026-11-27`):**
  - Himalayas: `https://himalayas.app/jobs/api` + `https://himalayas.app/robots.txt` (`HTTP 200`, `Allow: /`).
  - Jobicy: `https://jobicy.com/api/v2/remote-jobs` (official JSON API v2, `robots: false`; never crawl HTML).
  - Remote OK: `https://remoteok.com/api` + `https://remoteok.com/robots.txt` (`HTTP 200`, `Allow: /`, `Crawl-delay: 1`, `ai-train=no`, followed link-back required).

### B3.2 — Microsoft Learn Role & Catalog Expansion *(Independent after B1)*
- **Files:** `src/lib/sources/mslearn.ts`.
- **Fail-First Contract Tests:**
  - `T-B3.2a`: Fixture Catalog JSON verifies expanded `ROLES` (`administrator`, `security-operations-analyst`, `database-administrator`, `platform-engineer`, `network-engineer`, `ai-edge-engineer`, etc.), `MAX_PATHS = 360`, `posted_at` from `last_modified`, `cost_kind = 'free_programme'`.
- **ToS/Robots Evidence:** `https://learn.microsoft.com/api/catalog/?type=learningPaths&locale=en-us` (official public API, `robots: false`, `2026-11-27`).

### B3.3 — Existing Fetcher Honesty & Hardening Polish *(Independent)*
- **Files:** `src/lib/sources/remotive.ts`, `src/lib/sources/unstop.ts`, `src/lib/sources/contests.ts`, `src/lib/sources/mlh.ts`, `src/lib/sources/pakistan.ts`.
- **Fail-First Contract Tests:**
  - `T-B3.3a`: Unstop false-friend checks (`"open to all college years"`, `"founders worldwide"` -> `false`).
  - `T-B3.3b`: Codeforces/CLIST outputs label `"Typical languages"` rather than claiming API-returned language requirements.
  - `T-B3.3c`: MLH throws when `props.upcomingEvents` is missing; `pakistanPlace("Hyderabad, India") === null`.

### B4 — Pakistan Curated Ecosystem Expansion *(Independent)*
- **Files:** `src/lib/sources/curated.ts`.
- **Fail-First Contract Tests:**
  - `T-B4.1`: New Ignite, NIC, HEC, NASCON (`nascon.com.pk`, `HTTP 403` to bots), and CodePK entries all have `deadline_state = 'check_source'`, `open_to_pakistan = 'yes'`, valid `https://` official URLs, and never render `"Open now"`.
  - `T-B4.2`: `opendata.com.pk` dataset entries live strictly in `research` (`cost_kind = 'free_programme'`, never `scholarships` or `jobs`).

### B5 — Per-Category Coverage & Pagination Verification *(Final gate after B1–B4)*
- **Fail-First Tests:** `T-B5.1` (degrade guard across all new sources) & `T-B5.2` (`listCategory` past 1,500 rows with stable sort and exact total).
- **Live Sync Gate:** Run local sync and verify catalog meets target minimums (`>= 1,260` total rows across categories).

---

## Epic C — Card & Details Presentation (After Epic B Review)
1. **C1:** `OpportunityCard` trust line (`sourceLabel`, `Checked <relative>`, `cost_kind`, max 3 highlights, `deadline_state`, followed outbound links).
2. **C2:** `InsightSheet` ("What we could not verify", `rule_fallback` honest copy, omit empty sections).
3. **C3:** Category `EmptyState` naming feeding sources + map button guard verification.
