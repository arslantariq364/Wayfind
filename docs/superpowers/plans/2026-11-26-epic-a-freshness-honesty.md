# Epic A: Freshness & Honesty Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Wayfind's sync pipeline, database schema, fetchers, and queries honest, incremental, timeout-safe, and free of stale/duplicated/mislabelled listings (Defects 1–13).

**Architecture:** Split `/api/sync` into `phase=fetch`, `phase=enrich`, and `phase=refresh`; add dedicated trust columns (`source_hash`, `last_seen_at`, `cost_kind`, `deadline_state`, `canonical_key`, `enrichment_source`, `open_to_pakistan`, `raw_sources`); enforce fetcher-wins-over-Gemini; add cross-source dedup, GDG partial checkpointing, degraded-source pruning guard, and DB-level `listCategory` sorting/pagination.

**Tech Stack:** Next.js 16 App Router, TypeScript 5, Supabase Postgres, Node 26 native test runner (`node --test`), Gemini API.

**Spec:** `docs/prd-opportunity-trust.md` & `docs/architecture-opportunity-trust.md`

## Global Constraints
- Never bypass `robots.txt`, Cloudflare, 403/429, or a site's terms. Keep `WayfindBot` and `polite.ts`.
- Fetcher-parsed dates, URLs, prizes, locations, and country rules overwrite Gemini on conflict.
- Undated curated programmes must use `deadline_state = 'check_source'` and never render `"Open now"`.
- Jobs are `cost_kind = 'free_to_apply'`, never `'free_programme'`.
- `npm test` and `npm run build` must pass before Epic A is marked done.

---

### Task 1: Schema Migration & Core Types
- **Create:** `supabase/migrations/0007_opportunity_trust.sql`
- **Modify:** `src/lib/types.ts`
- Add `CostKind`, `DeadlineState`, `EnrichmentSource`, `OpenToPakistan`, `RawSourceRef`, and corresponding fields on `Opportunity` & `OpportunityInput`.

### Task 2: Trust Helpers & Fetcher-Wins Merge (TDD)
- **Create:** `src/lib/opportunity-trust.ts`
- **Test:** `tests/opportunity-trust.test.ts`
- Implement `canonicalizeUrl`, `computeCanonicalKey`, `computeSourceHash`, `deriveCostKind`, `deriveDeadlineState`, `deriveOpenToPakistan`, `mergeFetcherOverGemini`, and `isSourceDegraded`.
- Write failing-first tests for all functions, run `npm test` to confirm failure, implement, re-run to pass.

### Task 3: Fetcher Fixes (GDG, Arbeitnow, Remotive, Curated, Contests)
- **Modify:** `src/lib/sources/gdg.ts`, `src/lib/sources/index.ts`, `src/lib/sources/arbeitnow.ts`, `src/lib/sources/remotive.ts`, `src/lib/sources/curated.ts`, `src/lib/sources/contests.ts`
- **Test:** `tests/fetchers.test.ts`
- GDG partial checkpointing on budget expiry; `fetchArbeitnow(4)`; `cost_kind = 'free_to_apply'` on Remotive/Arbeitnow; Curated `icpc-asia-topi` finder URL, `daad-rise` `open_to_pakistan = 'no'`, `kaggle-comps` omitted when Kaggle keys exist; `skipped_missing_key` metadata on CLIST/Kaggle.

### Task 4: Sync Pipeline (`sync.ts`), Route (`/api/sync`), & Workflow (`sync.yml`)
- **Modify:** `src/lib/sync.ts`, `src/lib/opportunity-enrich.ts`, `src/app/api/sync/route.ts`, `.github/workflows/sync.yml`
- **Test:** `tests/sync.test.ts`
- Cross-source dedup (`canonical_key` + `raw_sources`), `source_hash` diffing, degrade guard (`< 20%` or `0`), `phase=fetch` / `phase=enrich` / `phase=refresh`, and separate `curl` steps in `sync.yml`.

### Task 5: Queries, Timing, & Card Trust Wiring
- **Modify:** `src/lib/queries.ts`, `src/lib/opportunity-facts.ts`, `src/components/dashboard/opportunity-card.tsx`
- **Test:** `tests/queries-and-facts.test.ts`
- `listCategory` DB-level sorting/pagination past 1,500; `free` filter uses `cost_kind = 'free_programme'`; `getTopMatches` / `refreshMatchesForUser` exclude `open_to_pakistan = 'no'`; `opportunityTiming` handles `deadline_state = 'check_source'` without `"Open now"`; `OpportunityCard` shows `source` and `Checked <relative>` from `last_seen_at`.

### Task 6: Verification & Code Review
- Add `"test": "node --test tests/*.test.ts"` to `package.json`.
- Run `npm test`, `npm run lint`, and `npm run build` in `.worktrees/epic-a-trust`.
- Perform `requesting-code-review` check against Epic A acceptance tests.

---

## Remediation Tasks (found during verification of the baseline)

### Task 7: Harden Trust Helpers (TDD)

**Problem found:** The baseline dedupes only by canonical URL, so the same event on MLH and Devpost (different URLs, same title/org/start day) still produces two cards. `computeSourceHash` omits `tags`, `logo_url`, and `posted_at`, so those fetcher fields never refresh. `deriveOpenToPakistan` has no rule for job-board location text, so USA-only Remotive jobs remain eligible.

**Changes:**
- `src/lib/opportunity-trust.ts`
  - Add `canonicalKeys(item): string[]` returning the canonical-URL key and, when title + organization + start day exist, the metadata key. `computeCanonicalKey` keeps returning the primary (URL key when present, else metadata key).
  - Rewrite `dedupeCrossSource` to union items that share **any** key, keep the richer winner, preserve every contributing `{source, external_id, url}` in `raw_sources`, and store the full key set on the winner as `dedupe_keys`.
  - Extend `computeSourceHash` to include `tags` (sorted), `logo_url`, and `posted_at`.
  - Add `inferOpenToPakistanFromLocation(text): OpenToPakistan`:
    - mentions Pakistan/PK -> `yes`
    - worldwide/anywhere/global/international -> `yes`
    - an explicit foreign country or region with no Pakistan/worldwide marker -> `no`
    - empty/ambiguous ("Remote", "Online", "Hybrid") -> `unknown`
  - `deriveOpenToPakistan` stays generic (explicit field, Pakistan place, gdg). Job fetchers call the new helper explicitly.
- `src/lib/types.ts`: add `dedupe_keys?: string[]` to `Opportunity`/`OpportunityInput`.

**Fail-first tests (add to `tests/opportunity-trust.test.ts`):**
- Two fixtures with different URLs but the same normalized title + organization + start day collapse to one winner and keep both refs.
- Changing only `tags` changes `computeSourceHash`.
- `inferOpenToPakistanFromLocation("USA Only") === "no"`, `("Worldwide") === "yes"`, `("Remote") === "unknown"`, `("Lahore, Pakistan") === "yes"`.

### Task 8: Sync Diff, Raw-Description Handoff, DB Dedupe, Degrade Fallback (TDD)

**Problem found:** Unchanged rows only get a heartbeat, so fetcher fields (notably tags) never refresh even though the product decision says they must. Gemini receives the stored structured JSON instead of the raw fetcher description. Duplicate rows from a previous run are never deleted, so a duplicate card survives even after the batch dedupes. On a fresh database with no `sync_runs` history, an empty fetch still prunes.

**Changes:**
- `supabase/migrations/0007_opportunity_trust.sql` (append; migration is new in this branch): add `source_description text` and `dedupe_keys text[] not null default '{}'`, with a GIN index on `dedupe_keys`.
- `src/lib/sync.ts`
  - For every fetched row, write the fetcher-owned fields that are not derived by enrichment: `title, organization, url, logo_url, location, is_remote, is_free, cost_kind, reward, starts_at, ends_at, deadline, deadline_state, posted_at, category, canonical_key, dedupe_keys, open_to_pakistan, raw_sources, source_hash, source_description, last_seen_at, updated_at`.
  - If `source_hash` is unchanged: preserve the existing `description`, `enrichment_source`, and enriched `tags` (the hash already covers every fetcher field, including tags, so unchanged means the fetcher values did not change); still update `last_seen_at`, `updated_at`, `raw_sources`, `dedupe_keys`, and `canonical_key`.
  - If new/changed: write all fetcher fields (including fetcher `tags`), write the rule-fallback structured description, and set `enrichment_source = 'pending'`.
  - `syncEnrichPhase` and `backfillLegacyDescriptions` pass `source_description` to enrichment. For legacy rows with no `source_description`, pass readable text (`structuredToReadableText(parsed)`) rather than the stored JSON envelope.
  - `src/lib/types.ts`: add `source_description?: string | null`.
  - After upserting, delete duplicate rows that share any `dedupe_keys` value with a winner but are not the winner `(source, external_id)`. Reassign `saved_opportunities`, `user_matches`, `notifications`, and `ai_insights` to the winner first (upsert with duplicate-ignore), then delete. Best-effort: if reassignment fails, log and do not delete that row.
  - Degrade guard: when `sync_runs` has no last-good count for a source, use the source's current DB row count as the baseline. Zero or <20% of a baseline >=5 is degraded and skips pruning.
  - Guard the separate stale-curated deletion with the same rule: if `getCurated()` returns 0 or <20% of the existing curated count (baseline >=5), do not delete stale curated rows.
- `src/lib/opportunity-enrich.ts`: no API change; verify the input description is raw text.

**Fail-first tests (extend `tests/sync-and-queries.test.ts`):**
- Changed deadline updates the existing row and marks it pending.
- Unchanged hash does **not** mark the row pending / does not call Gemini, preserves the existing enriched tags and description, and still updates `last_seen_at` plus `dedupe_keys`.
- Empty fetch with no sync-run history but 40 existing rows does not prune.
- An empty curated result does not delete existing curated rows.
- A duplicate loser row sharing `dedupe_keys` is deleted after the winner upserts.
- `syncEnrichPhase` sends `source_description` (not the structured JSON) to the enrichment input.

### Task 9: GDG Budget, Agent Free Filter, Card Honesty (TDD)

**Problem found:** GDG's total budget (175s) plus one 25s polite fetch can exceed the 200s source timeout, losing the partial list. The chatbot's `free_only` filter still uses `is_free`, so jobs leak into a "free" search. The card shows raw source ids and has no explicit restricted-region badge. Remotive's `candidate_required_location` (e.g. "USA Only") is stored only as `location`, so `deriveOpenToPakistan` returns `unknown` and USA-only jobs stay in "For you".

**Changes:**
- `src/lib/sources/gdg.ts`: chapter budget 100s, total budget 160s; cap each detail fetch's timeout to the remaining budget; keep returning the partial list.
- `src/lib/opportunity-trust.ts`: for `remotive` and `arbeitnow`, `deriveOpenToPakistan` applies `inferOpenToPakistanFromLocation(location)` before returning `unknown`. Explicit fetcher values still win.
- `src/lib/agent/tools.ts`: `free_only` filters `cost_kind = 'free_programme'`.
- `src/lib/opportunity-facts.ts`: add `sourceLabel(source)` with human labels for every registered source.
- `src/components/dashboard/opportunity-card.tsx`: render `sourceLabel(opp.source)`; when `opp.open_to_pakistan === "no"` show a "Restricted region" badge even if the matcher has no evaluation.
- No landing/auth/dashboard redesign.

**Fail-first tests:**
- GDG with a tight budget returns already-parsed events and does not throw.
- Agent free filter query uses `cost_kind=free_programme`.
- `deriveOpenToPakistan` for `source: "remotive"` returns `no` for "USA Only", `yes` for "Worldwide", and `unknown` for "Remote".
- `sourceLabel("remotive") === "Remotive"`, `sourceLabel("mslearn") === "Microsoft Learn"`.
- Card-level helper test proves a `open_to_pakistan="no"` row is marked restricted (test the helper, not the JSX).

### Task 10: Scraper Input Hardening & Partial Results (TDD)

**Problem found:** Several fetchers build `toISOString()` from unvalidated source dates and assume arrays/strings exist. One malformed record throws and loses the whole source. Arbeitnow, Devpost, Unstop and Kaggle lose already-fetched pages when a later page fails or when the outer 200 s source timeout fires. Devpost's `parsePeriod` rejects the en dash the site uses. These are the remaining scraper failure modes behind "missing listings" and "one bad row kills the feed".

**Changes:**
- Add `src/lib/sources/util.ts`:
  - `asArray<T>(value: unknown): T[]` — returns the array or `[]`.
  - `safeDate(value: string | number | null | undefined): Date | null` — parses strings or epoch milliseconds; invalid -> `null`.
  - `safeIso(value: string | number | null | undefined): string | null` — `safeDate` -> ISO or `null`.
  - `safeHttpUrl(value: string | null | undefined): string | null` — only absolute `http`/`https` URLs.
  - `pastBudget(startedAt: number, budgetMs: number): boolean`.
- `src/lib/sources/arbeitnow.ts`: guard `data.data`; skip records without a title or usable URL; default `tags`/`job_types` to `[]`; use `safeIso` for `posted_at`; add `opts = { fetchJSON?, budgetMs? }` (default budget 150 s); a later page failure logs and returns the pages already fetched; a first-page failure still throws.
- `src/lib/sources/remotive.ts`: guard `data.jobs`; skip records without a title or usable URL; default tags; use `safeIso`; add a `fetchJSON` test seam.
- `src/lib/sources/unstop.ts`: guard `res.data.data`; skip invalid deadlines and non-http URLs; add `opts = { fetchJSON?, budgetMs? }` (default budget 150 s); later page failure returns partial; first-page failure throws.
- `src/lib/sources/devpost.ts`: `parsePeriod` accepts both `-` and `–`; guard `hackathons`/`themes`; skip records without a title or URL; add `opts = { fetchJSON?, budgetMs? }` (default budget 150 s); a failed PK search logs and continues; a failed later global page returns partial.
- `src/lib/sources/contests.ts`: guard `data.result`, `data.objects` and Kaggle page arrays; Kaggle later page failure returns partial.
- No new source, no robots/ToS change, no browser impersonation.

**Fail-first tests (new `tests/scrapers-hardening.test.ts`):**
- `safeIso("not-a-date") === null`; `safeHttpUrl("javascript:alert(1)") === null`; `safeHttpUrl("https://example.com/x")` passes.
- Remotive with one invalid `publication_date` and one valid job returns the valid job and does not throw.
- Arbeitnow page 2 rejects -> returns page 1's tech job.
- Unstop page 2 rejects -> returns page 1's eligible item; invalid deadline is skipped.
- Devpost one PK search rejects -> global results still returned; `parsePeriod("Oct 30 – Dec 04, 2026")` parses.
- Kaggle page 2 rejects -> page 1's valid competition is returned.
- A fetcher with a budget of 1 ms stops before a second page and returns the first page.

### Task 11: Eligibility Text & Fetcher-Wins Merge Honesty (TDD)

**Problem found:** Curated programmes whose own eligibility text names Pakistan (e.g. Fulbright) store `open_to_pakistan = unknown`, and `mergeFetcherOverGemini` replaces a structured `yes` with that `unknown`. That loses a real, hand-checked country rule. Conversely, a fetcher `no` must always beat Gemini.

**Changes:**
- `src/lib/sources/curated.ts`: when an entry has no explicit `open_to_pakistan`, set `yes` only if its own eligibility/description text names Pakistan/PK; otherwise leave it `undefined` (never invent `no`).
- `src/lib/opportunity-trust.ts`: in `mergeFetcherOverGemini`, override `structured.eligibility.open_to_pakistan` only when the fetcher value is `yes` or `no`; preserve the structured value when the fetcher is `unknown`.
- No new listings or deadlines.

**Fail-first tests:**
- `getCurated()` Fulbright has `open_to_pakistan === "yes"`; DAAD RISE stays `"no"`.
- `mergeFetcherOverGemini` with fetcher `no` + structured `yes` -> `no`.
- `mergeFetcherOverGemini` with fetcher `unknown` + structured `yes` -> `yes` (does not erase text-derived eligibility).

### Task 12: Epic A Verification & Review

- Run `npm test`, `npm run lint`, `npm run build` in `.worktrees/epic-a-trust`; paste the output in the report.
- Dispatch a fresh code reviewer against the whole Epic A diff (requesting-code-review).
- Fix every Critical/Important finding or record a ruling.
