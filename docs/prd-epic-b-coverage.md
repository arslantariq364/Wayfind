# PRD Delta: Epic B — Coverage, Parallel Ingestion & Pakistan Ecosystem

**Author:** John (Product Manager)  
**Date:** 2026-11-27  
**Baseline PRD:** [prd-opportunity-trust.md](file:///home/alan226/Documents/Wayfind/opportunity-hub/.worktrees/epic-a-trust/docs/prd-opportunity-trust.md)  
**Source Audit:** [epic-b-source-audit.md](file:///home/alan226/Documents/Wayfind/opportunity-hub/.worktrees/epic-a-trust/docs/epic-b-source-audit.md)  
**Audiences Served:** (1) Tech students in Pakistan, (2) Tech job seekers (including remote roles legally open from Pakistan), (3) Researchers & early-career talent, (4) Scholarship seekers, (5) Hackathon & coding-competition participants.

---

## 1. Product Guardrails (Inherited — Do Not Re-Litigate)

1. **Legal & Politeness Bar:** Only documented official APIs or public feeds/sitemaps explicitly allowed by `robots.txt` for `WayfindBot/1.0`. Zero browser UA spoofing, zero headless browsers, zero bypass of Cloudflare/403/429/ToS.
2. **Epic A Trust Guarantees Preserved:** Every new/expanded source honors `source_hash` diffing, `cost_kind` (`free_to_apply` for jobs, `free_programme` for free courses/hackathons/scholarships), `deadline_state` (`check_source` on all undated curated items), fetcher-wins-over-Gemini, cross-source `dedupe_keys`, `open_to_pakistan` filtering on **For you**, and degraded-source prune guards.
3. **Explicitly Excluded by Audit Evidence:** Remotive `?category=` fan-out (free tier returns identical 17-job slice), Devpost detail HTML pass (Cloudflare-blocked; `/api/hackathons/{id}` is `404`), GDG chapter sitemap pages > 5 (`404`), `data.gov.pk` (`404`), `kontests.net` (`404`), LinkedIn/Rozee/Coursera/LeetCode HTML/CodeChef HTML, and random university HTML scraping.

---

## 2. Ordered Epic B Stories (B1 -> B5)

### Story B1: Parallel Ingestion & Resumable Checkpointing
**Goal:** Cut sync wall-clock time and eliminate serverless timeout failures by fetching sources concurrently through a bounded worker pool while strictly enforcing per-domain politeness and persisting resumable checkpoints.

- **Endpoints & Allow-Rules:** All 11 existing registered sources (`SOURCES` in `src/lib/sources/index.ts`), preserving each source's verified `robots.txt` / API rule from [epic-b-source-audit.md](file:///home/alan226/Documents/Wayfind/opportunity-hub/.worktrees/epic-a-trust/docs/epic-b-source-audit.md) via `polite.ts` / `http.ts`.
  - Paginated APIs (`arbeitnow`: `https://www.arbeitnow.com/api/job-board-api?page=1..4`; `devpost`: `https://devpost.com/api/hackathons`; `unstop`: `https://unstop.com/api/public/opportunity/search-result`) honor per-domain rate limits (1s pause on Arbeitnow, 2s `polite.ts` pacing on scraped hosts).
  - Route budget capped at `240s` (buffer inside `maxDuration = 300s`); per-source budgets run independently and persist cursor state in `sync_checkpoints`.
- **Fail-First Acceptance Tests:**
  - `T-B1.1` (**Concurrent pool + per-domain politeness**): With a fixture HTTP client and two sources on different domains (each taking 100ms), parallel fetch completes in `< 160ms` (concurrent across domains), while two requests to the same domain remain serialized with `>= minGapMs` separation.
  - `T-B1.2` (**Checkpoint resume without duplicates or loss**): Given a paginated source whose budget expires after page 2 of 4, `syncFetchPhase` persists `cursor = "page:3"` in `sync_checkpoints` and returns partial items; the next invocation resumes at page 3, upserts pages 3–4, clears the cursor on completion, and produces 0 duplicate rows and 0 premature prunes.
  - `T-B1.3` (**Tier independence & backward compatibility**): `phase=fetch&tier=fast` and `phase=fetch&tier=slow` run independently without clobbering each other's checkpoints; a legacy sequential fallback flag (`parallel=false` or env toggle) remains callable and passes existing sync tests.

---

### Story B2: Sitemap-Based Discovery for Robots-Allowed Sources (GDG Pakistan First)
**Goal:** Replace slow chapter-page crawling on `gdg.community.dev` (currently timing out with **0 rows**) with a reusable, robots-compliant sitemap index -> child sitemap discovery engine backed by `seen_urls` deduplication.

- **Endpoints & Allow-Rules:**
  - `https://gdg.community.dev/sitemap.xml` -> allow-listed child sitemaps matching `^https://gdg\.community\.dev/sitemap-events-(\d{4})-(\d{2})\.xml$` (current month + next 3 months) -> allow-listed event URLs matching `^https://gdg\.community\.dev/events/details/` and strict word-bounded Pakistan city/campus chapter slugs (`pakistan`, `lahore`, `karachi`, `kolachi`, `islamabad`, `rawalpindi`, `peshawar`, `quetta`, `multan`, `faisalabad`, `fast`, `nust`, `lums`, `giki`, `comsats`, `uet`, `ned`, `szabist`, `bahria`, `air-university` — avoiding false positives like `parnaiba`).
  - **Allow-Rule:** `gdg.community.dev/robots.txt` (`HTTP 200`, verified `2026-11-27`) allows `/sitemap.xml`, `/sitemap-events-*.xml`, and `/events/details/*` for `WayfindBot/1.0` with `Crawl-delay: 2`; disallows `/api/` and `/gql/` (never called).
  - Per-run sitemap cap: `<= 200` detail URLs per source per run; already-seen canonical URLs skipped via `seen_urls`; each discovered event passes through `gdg.ts`'s existing event detail mapper with per-event checkpointing.
- **Fail-First Acceptance Tests:**
  - `T-B2.1` (**Sitemap index + allow-list + robots/Cloudflare guard**): Given a fixture sitemap index pointing to two child sitemaps (`sitemap-events-2026-12.xml` and `sitemap-forums.xml`), the parser follows only the allow-listed event sitemap, skips disallowed `/api/` or `/gql/` URLs, skips any URL whose fetch raises `BlockedError` (Cloudflare/403/429) without crashing the run, and enforces the `<= 200` URL cap.
  - `T-B2.2` (**`seen_urls` dedup & strict Pakistan matching**): A URL already recorded in `seen_urls` (within freshness TTL) is not re-fetched; false-positive slug `gdg-parnaiba-presents-devfest-parnaiba-2026` is rejected while `gdg-cloud-lahore-presents-devfest-cloud-lahore-2026` and `gdg-peshawar-presents-devfest-peshawar-2026` are accepted.
  - `T-B2.3` (**GDG timeout partial recovery**): When the GDG time budget expires after 2 of 5 discovered Pakistan event detail pages, `fetchGdgPakistan` returns those 2 events and checkpoints progress rather than returning 0.

---

### Story B3: New & Expanded Official-API Sources (One Story per Source Family)

#### Story B3.1: Remote Tech Job APIs — Himalayas, Jobicy & Remote OK
**Goal:** Replace Remotive's 17-job free-tier cap with three high-volume, legally clean official remote job APIs with honest Pakistan eligibility and `free_to_apply` cost tagging.

- **Endpoints & Allow-Rules:**
  1. **Himalayas (`himalayas`):** `https://himalayas.app/jobs/api?limit=20&cursor=...` (official public JSON API with cursor pagination; `himalayas.app/robots.txt` `HTTP 200` allows `/`; ToS requires using exact `applicationLink`, visible source attribution to Himalayas, expiry cleanup, and no re-syndication to Google/LinkedIn Jobs).
  2. **Jobicy (`jobicy`):** `https://jobicy.com/api/v2/remote-jobs?count=50&cursor=...` (official public JSON API v2, `robots: false` because API terms govern and HTML `robots.txt` is Cloudflare-gated — **never crawl Jobicy HTML**; ToS requires crediting Jobicy with direct link back to job URL and polling `<= 1x/hour`, satisfied by 6h `fast` tier).
  3. **Remote OK (`remoteok`):** `https://remoteok.com/api` (official public JSON API; `remoteok.com/robots.txt` `HTTP 200` allows `/` with `Crawl-delay: 1` and `Content-Signal: search=yes,ai-train=no,use=reference`; ToS requires a followed backlink to the Remote OK job URL and crediting Remote OK; never use for AI training).
- **Registration:** All three registered in `SOURCES`, `TIERS.fast`, `SOURCE_CATEGORIES` (`allowed: ["jobs", "internships"], fallback: "jobs"`), `JOB_BOARDS`, and `SOURCE_LABELS`.
- **Fail-First Acceptance Tests (No Live Network):**
  - `T-B3.1a` (**Contract fixtures & `isTechRole`**): Fixture JSON payloads for Himalayas, Jobicy, and Remote OK map tech roles to `jobs`/`internships`, drop non-tech roles (e.g., "Account Executive", "Nurse"), and set `cost_kind = 'free_to_apply'` (excluded from Free filter).
  - `T-B3.1b` (**Pakistan eligibility mapping**): Himalayas `locationRestrictions: ["US"]` -> `open_to_pakistan = 'no'`; `locationRestrictions: []` or `["Worldwide"]` -> `'yes'`; `locationRestrictions: ["PK"]` -> `'yes'`. Jobicy `jobGeo: "USA"` -> `'no'`, `"Worldwide"` / `"Anywhere"` -> `'yes'`, `"APAC"` -> `'yes'`. Remote OK `location: "US Only"` -> `'no'`, `""` / `"Worldwide"` -> `'yes'`/`'unknown'` honestly (never inventing `"yes"` for ambiguous `"Remote"`).
  - `T-B3.1c` (**Attribution URLs & cross-source dedup**): Himalayas uses exact `applicationLink` (and retains Himalayas source attribution); Remote OK uses its Remote OK `url`; identical canonical URLs across Himalayas + Arbeitnow or Jobicy + Remotive collapse to one card in `dedupeCrossSource`.

#### Story B3.2: Microsoft Learn Role & Catalog Expansion
**Goal:** Close cloud, security, infrastructure, database, and AI-edge learning gaps for students using the existing official Catalog API.

- **Endpoint & Allow-Rule:** `https://learn.microsoft.com/api/catalog/?type=learningPaths&locale=en-us` (official public Microsoft Learn Catalog API, `robots: false`, no key required; verified 841 total learning paths on `2026-11-27`).
- **Changes:** Add missing tech roles to `ROLES` (`administrator`, `security-operations-analyst`, `database-administrator`, `platform-engineer`, `network-engineer`, `identity-access-admin`, `ai-edge-engineer`, `support-engineer`, `maker`, `startup-founder`), raise `MAX_PATHS` from `160` to `360`, map `last_modified` -> `posted_at`, keep `cost_kind = 'free_programme'` and `open_to_pakistan = 'yes'`.
- **Fail-First Acceptance Tests:**
  - `T-B3.2a`: Fixture Catalog JSON containing `security-operations-analyst`, `database-administrator`, and `platform-engineer` paths plus a non-tech `parent-guardian` path keeps the tech paths (up to `MAX_PATHS`), drops `parent-guardian`, sets `cost_kind = 'free_programme'`, and sets `posted_at` from `last_modified`.

#### Story B3.3: Existing Source Honesty & Hardening Polish
**Goal:** Close every remaining audit gap across existing fetchers without changing fail-closed guarantees.

- **Endpoints & Allow-Rules:**
  - `remotive` (`https://remotive.com/api/remote-jobs`): single API call (do not fan out `?category=`; respect 4x/day cadence).
  - `unstop` (`https://unstop.com/api/public/opportunity/search-result`, `Allow: /api/public/*`): keep strict sentence-level worldwide check.
  - `devpost` (`https://devpost.com/api/hackathons`): keep listing JSON + Official Rules disclaimer; no HTML detail pass.
  - `mlh` (`https://www.mlh.com/seasons/{year}/events`, `Allow: /`, `Disallow: /v4/`): keep fail-closed check on `props.upcomingEvents`.
  - `codeforces` (`https://codeforces.com/api/contest.list?gym=false`) & `clist` (`https://clist.by/api/v4/contest/`): replace language wording so it reads *"Typical languages"* rather than implying the API returned language requirements.
  - `pakistan.ts`: expand Pakistani cities safely while keeping `Hyderabad` matched only when `Pakistan` or `PK` also appears.
- **Fail-First Acceptance Tests:**
  - `T-B3.3a`: `statesWorldwideEligibility` returns `false` for `"open to all college years"` and `"founders worldwide"`, and `true` for `"Who can participate: students worldwide"`.
  - `T-B3.3b`: `fetchCodeforces` / `fetchClist` fixture outputs contain `"Typical languages"` and never claim the API requires specific languages.
  - `T-B3.3c`: `fetchMlh` throws when `props.upcomingEvents` is missing; `pakistanPlace("Hyderabad, India")` returns `null` while `pakistanPlace("Hyderabad, Sindh, Pakistan")` returns `"Hyderabad"`.

---

### Story B4: Pakistan Curated Ecosystem Expansion
**Goal:** Materially expand honest Pakistan-specific coverage for scholarships, research, entrepreneurship/incubation, and local coding events without scraping university HTML or 403-protected sites.

- **Endpoint & Allow-Rule:** Static curated entries in `src/lib/sources/curated.ts` (`source: "curated"`, no live scraping; every URL verified official & stable, `deadline_state: "check_source"`, `open_to_pakistan: "yes"`).
  - **National Tech & Training:** Ignite National Technology Fund (`https://ignite.org.pk/`), National Incubation Centers (NIC network via `https://ignite.org.pk/`), HEC Indigenous PhD Fellowship & HEC Overseas Scholarships (`https://www.hec.gov.pk/english/scholarshipsgrants/`), DigiSkills / PM Youth tech schemes (only verified stable official URLs).
  - **Local Coding Competitions & Hackathons:** NASCON FAST Islamabad (`https://nascon.com.pk/`, curated-only because `HTTP 403` to bots), CodePK / Digital Pakistan Speed Programming (`https://ignite.org.pk/`), plus existing `softec` and `icpc-asia-topi`.
  - **Open Data Pakistan Research Resources:** Curated `research` entries pointing to verified structured open datasets on `https://opendata.com.pk/` (e.g., Pakistan Sign Language Dataset, PSLM/HIES Education & ICT Microdata, Pakistan E-Commerce Dataset) — clearly framed as open-data research resources, never mislabelled as scholarships or jobs.
- **Fail-First Acceptance Tests:**
  - `T-B4.1`: Every newly added Pakistan curated item has `deadline_state === "check_source"`, `deadline === null`, `open_to_pakistan === "yes"`, a valid `https://` official URL, and `opportunityTiming(item).status !== "Open now"` (renders `"Deadline not listed — confirm on the official page"`).
  - `T-B4.2`: Every `opendata.com.pk` curated entry is categorized strictly under `"research"`, never `"scholarships"` or `"jobs"`.

---

### Story B5: Per-Category Coverage Targets & Plausible-Count Guard Verification
**Goal:** Verify after a full sync against local Supabase that every audience sees a materially larger, honest catalog with working DB-level pagination past 1,500 and plausible-count pruning protection.

#### Per-Category Coverage Targets & Plausible-Count Guards
| Category | Baseline (Epic A, `2026-11-27`) | Epic B Target Minimum Live Rows | Primary Feeding Sources After Epic B | Plausible-Count Degrade Guard Floor |
|---|---:|---:|---|---|
| `jobs` | 351 | **>= 700** | `arbeitnow`, `himalayas`, `jobicy`, `remoteok`, `remotive` | Per-source: `0` or `< 20%` of `last_good_count` (when `>= 5`) skips prune |
| `courses` | 178 | **>= 350** | `mslearn` (expanded roles), `curated` | Per-source: `mslearn < 20%` of `last_good_count` skips prune |
| `hackathons` | 128 | **>= 120** | `devpost`, `mlh`, `unstop`, `gdg` | Per-source `< 20%` guard |
| `internships` | 22 | **>= 30** | `arbeitnow`, `himalayas`, `jobicy`, `remoteok`, `remotive` | Shared job-board per-source `< 20%` guard |
| `scholarships` | 17 | **>= 22** | `curated` (expanded HEC/national + international) | `curated < 20%` of baseline skips delete |
| `research` | 12 | **>= 18** | `curated` (incl. `opendata.com.pk` datasets + fellowships) | `curated < 20%` of baseline skips delete |
| `competitions` | 9 | **>= 12** | `codeforces`, `curated` (`icpc-asia-topi`, `nascon`, `codepk`, etc.), + `clist`/`kaggle` when keys set | Per-source `< 20%` guard (`clist`/`kaggle` skip when keys absent) |
| `events` | 1 | **>= 10** | `gdg` (via B2 event sitemaps), `curated` (`softec`, NIC/Ignite) | Per-source `< 20%` guard |
| **Total Catalog** | **718** | **>= 1,260** | All allowed sources | Zero silent wipes on partial/upstream failures |

- **Fail-First Acceptance Tests:**
  - `T-B5.1` (**Degrade guard across new sources**): Any new source (`himalayas`, `jobicy`, `remoteok`, `gdg`) returning `0` or `< 20%` of its `sync_checkpoints.last_good_count` (when `>= 5`) is marked `degraded: true` and prunes `0` rows; a plausible count (`>= 20%`) prunes normally.
  - `T-B5.2` (**Category pagination past 1,500**): `listCategory` with `> 1,500` rows in `jobs` returns exact `total > 1,500`, maintains stable ordering on `deadline` / `newest`, and never drops the newest deadline.
