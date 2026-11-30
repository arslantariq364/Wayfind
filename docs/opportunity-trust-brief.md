# Opportunity Trust Brief — Phase 0 (Mary, Business Analyst)

**Date:** 2026-11-26  
**Scope:** `src/lib/sources/*`, `src/lib/sync.ts`, `src/lib/opportunity-enrich.ts`, `src/lib/opportunity-schema.ts`, `src/lib/queries.ts`, `src/lib/opportunity-facts.ts`, `src/components/dashboard/opportunity-card.tsx`, `src/components/dashboard/insight-sheet.tsx`

---

## 1. What "Reliable" Means for a Student in Pakistan

A student in Pakistan opening Wayfind should be able to trust every card on sight:
1. **Real & Current:** The listing still exists on its source portal, and if the source changed its deadline, title, prize, or URL, Wayfind reflects that change on the next sync.
2. **Honest Dates:** Every card has either a real deadline/schedule in PKT (`Asia/Karachi`) or an explicit statement that no deadline is published (*"Deadline not listed — confirm on the official page"*). Undated annual scholarships never look "Open now".
3. **Honest Country Eligibility:** Listings restricted to US/EU/UK/India/etc. (`open_to_pakistan = no`) are hidden from **For you** and clearly badged on category tabs.
4. **Honest Cost:** Jobs are labelled **Free to apply** (or show salary), never mislabelled as a "Free" programme alongside free courses.
5. **No Duplicates or Stale Ghosts:** Cross-source duplicates (e.g., Kaggle live + curated, or same hackathon on Devpost + MLH) collapse to one card; transient source outages never wipe a whole source's rows.
6. **Clear Provenance:** Every card shows its source, when Wayfind last checked it (`Checked <relative time>`), and links directly back to the official source page.

---

## 2. Defect Verification Against the Current Codebase

All 13 defects were verified directly against `origin/main` (`5b06fd1`):

| # | Defect | Verified Status & Exact Code Location |
|---|---|---|
| 1 | **`sync.ts` never updates a live row** | **Confirmed.** `src/lib/sync.ts:110-129` pushes existing matches into `seenExistingIds` and only updates `updated_at` (`sync.ts:127`). Changed deadlines, titles, prizes, URLs, locations, and descriptions are silently ignored forever. There is no `source_hash` comparison and no fetcher-wins-over-Gemini merge. |
| 2 | **Fetch & Enrich sequential in one 300s route** | **Confirmed.** `src/app/api/sync/route.ts:6,57-66` runs `syncOpportunities` (up to 200s per source in `src/lib/sources/index.ts:63` + 170s Gemini budget in `src/lib/sync.ts:138`) followed by `refreshAllUsers(admin)` inside a single `maxDuration = 300` route. `.github/workflows/sync.yml:50` makes one `curl` call per tier. |
| 3 | **GDG 150s chapter budget + 200s source timeout discards all events** | **Confirmed.** `src/lib/sources/gdg.ts:36,163` stops scanning chapters at 150s, then lines `184-284` loop sequentially over every discovered event calling `eventDetails(summary.url)` with `politeText` (2s gap each) and **no remaining time budget check**. If event detail fetches push total runtime past `SOURCE_TIMEOUT_MS` (200s in `sources/index.ts:63`), `withTimeout` rejects the entire `fetchGdgPakistan()` promise and `fetchAllSources` records `count: 0`, throwing away every event already parsed. |
| 4 | **Empty/degraded "successful" fetch wipes a source** | **Confirmed.** `src/lib/sync.ts:185-211` checks only `if (!r.ok || r.source === "curated") continue;`. If a source returns `ok: true` with `count: 0` (or `< 20%` of its normal count due to a partial API hiccup), `seenExistingSet` is empty/tiny and the 7h/30h window (or `pruneMode === "immediate"`) deletes all existing rows for that source. |
| 5 | **`fetchArbeitnow` called with 2 pages instead of 4** | **Confirmed.** `src/lib/sources/index.ts:23` calls `fetchArbeitnow(2)`, whereas `src/lib/sources/arbeitnow.ts:21-27` documents and defaults to `pages = 4` (~1,200 postings with 1s pause). |
| 6 | **`is_free` is `true` for every job; Free filter leaks jobs** | **Confirmed.** `src/lib/sources/remotive.ts:47` and `src/lib/sources/arbeitnow.ts:57` hardcode `is_free: true`. `src/lib/queries.ts:60` filters `if (f.free) query = query.eq("is_free", true)`, so clicking **Free only** on `/dashboard/jobs` or `/dashboard/internships` matches every paid company job. |
| 7 | **No cross-source deduplication** | **Confirmed.** `src/lib/sync.ts:94` deduplicates only by `${i.source}:${i.external_id}`. Identical listings from two sources (e.g., an MLH hackathon also on Devpost, or an Arbeitnow job also on Remotive) produce two separate cards. |
| 8 | **Curated undated programmes look open / hardcoded ICPC Topi year / DAAD RISE** | **Confirmed.** `src/lib/sources/curated.ts:134` sets `deadline: null` on all 43 static items (note: `ITEMS` currently has 43 entries, not 52). `src/lib/opportunity-facts.ts:272-274` renders `curated` with `status: "Annual"`, `primary: "Dates change every year"`, and no explicit `deadline_state` column (`dated \| rolling \| check_source \| closed_season`). `curated.ts:84` hardcodes `https://icpc.global/regionals/finder/Asia-Topi-2026`. `curated.ts:49` has DAAD RISE (US/CA/UK/IE only) with text `"RESTRICTED REGION"`, but no DB/fetcher `open_to_pakistan = no` signal. |
| 9 | **Kaggle duplicated when API key is configured** | **Confirmed.** `src/lib/sources/curated.ts:86` always emits `id: "kaggle-comps"` even when `KAGGLE_API_TOKEN` or `KAGGLE_USERNAME`/`KAGGLE_KEY` is configured and `fetchKaggle()` (`src/lib/sources/contests.ts:240`) returns live Kaggle competitions. |
| 10 | **`listCategory` caps at 1,500 rows with no `ORDER BY`** | **Confirmed.** `src/lib/queries.ts:47-53` runs `.limit(1500)` with no `.order(...)` before slicing in-memory. When a category exceeds 1,500 rows, Postgres returns an arbitrary 1,500-row subset and newest/soonest-deadline listings can silently vanish. |
| 11 | **Cards lack `source`, `Checked <relative>`, and `deadline_state`; "Not eligible" visibility** | **Confirmed.** `src/components/dashboard/opportunity-card.tsx` displays `organization`, `title`, eligibility badge (`Eligible` / `Check reqs` / `Not eligible`), `timing`, and `points`, but **does not show source label or `Checked <relative>` (`last_seen_at`)**. `getTopMatches` (`queries.ts:124`) already hides `ineligible` on "For you" and `listCategory` (`queries.ts:83-86`) shows them sorted last; this behavior must be preserved and paired with explicit `open_to_pakistan = no` handling. |
| 12 | **`open_to_pakistan = no` not enforced at query/sync level** | **Confirmed.** `open_to_pakistan` currently lives only inside the JSON string `opportunities.description` (`opportunity-schema.ts:99`). There is no top-level `open_to_pakistan` column or fetcher rule, and `refreshMatchesForUser` (`sync.ts:384-388`) scores all active opportunities without a fast DB/column filter, relying solely on `buildMatcher` JSON parsing. |
| 13 | **CLIST/Kaggle missing-key logging** | **Confirmed.** `src/lib/sources/contests.ts:129,243` logs `console.info(...)` and returns `[]`. Needs to surface cleanly in `sync_runs.results` as a single structured note (`skipped_missing_key`) without fake placeholder cards. |

---

## 3. Candidate NEW Sources (For Epic B — Research Only)

Every candidate below is evaluated strictly against Product Decisions #2, #3, and #8 (official API or `robots.txt`-allowed structured data for `WayfindBot`, no browser UA spoofing, no headless bypass). **None are added in Epic A.**

| Candidate | Endpoint / Feed | Legal / `robots.txt` Check Required in PR | Verdict |
|---|---|---|---|
| **Himalayas** | `https://himalayas.app/jobs/api` (public remote jobs JSON API, documented offset/limit) | Check `robots.txt` & API rate/attribution terms; filter via `isTechRole` + `open_to_pakistan` / worldwide remote check | **Strong Candidate** |
| **Jobicy** | `https://jobicy.com/api/v2/remote-jobs` (official public RSS/JSON v2 API) | Verify attribution requirement & `robots.txt`; filter via `isTechRole` + region (`geo` field) | **Strong Candidate** |
| **Remote OK** | `https://remoteok.com/api` (public JSON feed, requires link-back attribution) | Check `robots.txt` & ToS attribution rules for `WayfindBot`; filter via `isTechRole` | **Candidate (verify ToS)** |
| **Remotive category filters** | `https://remotive.com/api/remote-jobs?category=software-dev` (and `data`, `devops`, `qa`, `design`) | Already an approved official API in `remotive.ts`; avoids wasting the 300-row limit on non-tech roles | **Strong Candidate (low effort)** |
| **MS Learn role gaps** | `https://learn.microsoft.com/api/catalog/?type=learningPaths&locale=en-us` | Already approved official API in `mslearn.ts`; expand `ROLES` / `MAX_PATHS` (currently capped at 160) | **Strong Candidate (low effort)** |
| **GDG sitemap pages > 8** | `https://gdg.community.dev/sitemap-chapters.xml?p=N` | Currently capped at `MAX_SITEMAP_PAGES = 8` (`gdg.ts:34`); check `robots.txt` + chapter count | **Candidate (only after GDG checkpointing)** |
| **Devpost detail API** | Check if `devpost.com/api/hackathons/{id}` exists without Cloudflare | `*.devpost.com` HTML pages are behind Cloudflare (`cf-mitigated: challenge`) — **never bypass** | **Reject HTML; test API only** |
| **HEC / PIAIC / NAVTTC** | No documented public JSON/RSS APIs | Keep as `curated` with `deadline_state: "check_source"` unless an official open data feed is published | **Curated Only** |
| **LinkedIn / Rozee / Coursera / LeetCode HTML / CodeChef HTML** | N/A | Explicitly forbidden by ToS & Product Decision #8 | **Rejected** |
