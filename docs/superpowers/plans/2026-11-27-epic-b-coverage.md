# Epic B: Coverage, Parallel Ingestion & Pakistan Ecosystem Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Expand Wayfind from 718 to `>= 1,260` honest, current, Pakistan-eligible opportunities using a parallel, resumable, robots-compliant ingestion pipeline (`B1 -> B5`).

**Architecture:** Run sources concurrently in a bounded worker pool (`concurrency = 5`) inside a `240s` route budget while serializing per-domain requests through `polite.ts::paceHost`. Persist per-source cursors and `last_good_count` in `sync_checkpoints`, deduplicate sitemap-discovered URLs in `seen_urls`, split GitHub Actions into parallel `fetch-fast`/`fetch-slow` -> `enrich` -> `refresh` jobs, and expand coverage with Himalayas, Jobicy, Remote OK, MS Learn roles, GDG event sitemaps, and Pakistan curated programmes.

**Tech Stack:** Next.js 16 App Router, TypeScript 5, Supabase Postgres (`0008_parallel_ingestion_and_sitemaps.sql`), Node 26 native test runner (`node --test`).

**Spec:** [epic-b-source-audit.md](file:///home/alan226/Documents/Wayfind/opportunity-hub/.worktrees/epic-a-trust/docs/epic-b-source-audit.md), [prd-epic-b-coverage.md](file:///home/alan226/Documents/Wayfind/opportunity-hub/.worktrees/epic-a-trust/docs/prd-epic-b-coverage.md), [architecture-parallel-ingestion.md](file:///home/alan226/Documents/Wayfind/opportunity-hub/.worktrees/epic-a-trust/docs/architecture-parallel-ingestion.md).

## Global Constraints
- Only documented official APIs or `robots.txt`-allowed feeds/sitemaps for `WayfindBot/1.0`. Zero browser UA spoofing, zero headless browsers, zero Cloudflare/403/429 bypass.
- Preserve all Epic A trust invariants (`source_hash`, `cost_kind`, `deadline_state`, fetcher-wins-over-Gemini, `dedupe_keys`, `open_to_pakistan` filtering on For you, degrade prune guards).
- No live network calls in unit tests (all fetchers tested with recorded fixture payloads).
- `.env.local` stays untracked and is never committed.
- `npm test`, `npm run lint`, and `npm run build` must pass with command output verified before stopping.

## Review Focus
- **Same-host burst under concurrency:** Multiple parallel tasks targeting the same domain must still serialize through `paceHost(host, gapMs)` with `>= gapMs` spacing so Crawl-delay and API pauses are never violated.
- **Partial / mid-source timeout pruning:** When a source returns `partial: true` or `nextCursor !== null` (or is deferred by `routeBudgetMs`), `syncFetchPhase` must NEVER prune that source's existing rows.
- **Checkpoint corruption on failed source:** When a source throws (`ok: false`), its previous `sync_checkpoints.cursor` and `last_good_count` must remain intact and pruning must be skipped.
- **False-positive city slugs & stale `seen_urls`:** Sitemap discovery must reject non-Pakistan slugs containing city substrings (e.g., `parnaiba`) and respect TTLs on `seen_urls` (`24h` for `ok`, `7d` for `past_or_irrelevant` / `disallowed`).
- **Backward compatibility with minimal Supabase mocks:** `syncFetchPhase` must degrade gracefully when `sync_checkpoints` or `seen_urls` returns empty/unconfigured in existing unit test mocks.

---

### Task B1: Parallel Ingestion, Per-Domain Pacing & Resumable Checkpoints
**Scope:** Ship B1 independently before B2–B5.

**Files:**
- Create: `supabase/migrations/0008_parallel_ingestion_and_sitemaps.sql`
- Create: `src/lib/sources/pool.ts`
- Modify: `src/lib/sources/polite.ts`, `src/lib/sources/http.ts`, `src/lib/sources/arbeitnow.ts`, `src/lib/sources/index.ts`, `src/lib/sync.ts`, `src/app/api/sync/route.ts`, `.github/workflows/sync.yml`
- Test: `tests/parallel-ingestion.test.ts`

- [ ] **Step 1 (RED):** Write failing contract tests in `tests/parallel-ingestion.test.ts` covering `T-B1.1` (worker pool concurrency + `paceHost` same-host serialization vs. cross-host parallelism), `T-B1.2` (Arbeitnow cursor checkpoint & resume + `syncFetchPhase` partial skip-prune + cursor resume), and `T-B1.3` (route budget deferral, `parallel: false` legacy fallback, `sync_checkpoints.last_good_count` degrade baseline). Run `npm test` to confirm RED.
- [ ] **Step 2 (GREEN):**
  - Add `0008_parallel_ingestion_and_sitemaps.sql` (`sync_checkpoints` & `seen_urls`, RLS enabled).
  - Export `paceHost` & `resetPolitePacingForTests` from `src/lib/sources/polite.ts`; route `getJSON` in `src/lib/sources/http.ts` through `paceHost`.
  - Implement `runWorkerPool` & `SourceFetchContext`/`SourceFetchOutput` in `src/lib/sources/pool.ts`.
  - Add `fetchArbeitnowWithCheckpoint` in `src/lib/sources/arbeitnow.ts` while keeping `fetchArbeitnow` backward-compatible.
  - Update `fetchAllSources` in `src/lib/sources/index.ts` with `DEFAULT_POOL_CONCURRENCY = 5`, `ROUTE_FETCH_BUDGET_MS = 240_000`, `CHECKPOINT_SOURCES`, and `parallel = false` fallback.
  - Wire `loadSyncCheckpoints` / `upsertSyncCheckpoint`, partial skip-prune, and `last_good_count` baseline in `src/lib/sync.ts` and `parallel`/`concurrency` query params in `src/app/api/sync/route.ts`.
  - Split `.github/workflows/sync.yml` into `fetch-fast` + `fetch-slow` -> `enrich` -> `refresh`.
- [ ] **Step 3 (VERIFY & REVIEW):** Run `npm test`, `npm run lint`, and `npm run build` in `.worktrees/epic-b-coverage`; dispatch `requesting-code-review` subagent; fix any Critical/Important findings; apply `0008` migration locally, restart dev server on `http://localhost:3000`, run local sync, and report per-category DB counts. **STOP for user review before B2.**

---

### Task B2: Sitemap Discovery Engine & GDG Pakistan Event Sitemaps *(After B1 Review)*
**Files:** `src/lib/sources/sitemap.ts`, `src/lib/sources/gdg.ts`, `src/lib/sync.ts`, `tests/sitemap-and-gdg.test.ts`
- [ ] Write fail-first tests (`T-B2.1`–`T-B2.3`), implement `discoverSitemapUrls` (`<= 200` cap, child sitemap allow-list, `DisallowedError`/`BlockedError` skips, `seen_urls` TTL), migrate `gdg.ts` to monthly `sitemap-events-YYYY-MM.xml`, verify & review.

### Task B3.1: Remote Job APIs — Himalayas, Jobicy & Remote OK *(After B2; 1 PR per source family)*
**Files:** `src/lib/sources/himalayas.ts`, `src/lib/sources/jobicy.ts`, `src/lib/sources/remoteok.ts`, `src/lib/sources/index.ts`, `src/lib/source-categories.ts`, `src/lib/opportunity-facts.ts`, `src/lib/opportunity-trust.ts`, `src/lib/sync.ts`, `tests/remote-job-sources.test.ts`
- [ ] Write fail-first contract fixture tests (`T-B3.1a`–`T-B3.1c`), implement mappers with `isTechRole`, `cost_kind='free_to_apply'`, `open_to_pakistan` rules, and attribution URLs, verify & review.

### Task B3.2 & B3.3: MS Learn Expansion & Existing Fetcher Hardening Polish
**Files:** `src/lib/sources/mslearn.ts`, `src/lib/sources/remotive.ts`, `src/lib/sources/unstop.ts`, `src/lib/sources/contests.ts`, `src/lib/sources/mlh.ts`, `src/lib/sources/pakistan.ts`, `tests/fetchers.test.ts`
- [ ] Write fail-first tests (`T-B3.2a`, `T-B3.3a`–`T-B3.3c`), expand MS Learn `ROLES` & `MAX_PATHS = 360`, fix `"Typical languages"` wording, add Unstop/MLH/Hyderabad tests, verify & review.

### Task B4: Pakistan Curated Ecosystem Expansion
**Files:** `src/lib/sources/curated.ts`, `tests/fetchers.test.ts`
- [ ] Write fail-first tests (`T-B4.1`–`T-B4.2`), add verified Ignite, NIC, HEC, NASCON, CodePK, and `opendata.com.pk` (`research`) curated entries with `deadline_state='check_source'`, verify & review.

### Task B5: Coverage Targets & Pagination Verification
**Files:** `tests/sync-and-queries.test.ts`
- [ ] Verify degrade guard across all new sources (`T-B5.1`), pagination past 1,500 (`T-B5.2`), full `npm test` + `npm run lint` + `npm run build`, live local sync, and final category count report (`>= 1,260` total rows).
