# UX Specification: Trust Card & Details Sheet (Sally, UX Designer)

**Author:** Sally (UX Designer)  
**Constraint:** Compact, high-trust refinements to `OpportunityCard`, `InsightSheet`, and `EmptyState` only. **No dashboard or landing page redesign.**

---

## 1. Compact Opportunity Card (`opportunity-card.tsx`)

Keep the existing card layout, corner category badge, score ring, and action bar. Add/refine only the trust signals:

1. **Meta Line (under organization / above or beside badges):**
   - **Source label** (e.g., `Devpost`, `Remotive`, `GDG Pakistan`, `Curated`) + **Last checked** (`Checked 2h ago` computed from `last_seen_at`, falling back to `updated_at`).
   - Subtle muted styling (`text-[11px] text-fg-subtle`) so it never crowds the title.
2. **Eligibility & Region Badges:**
   - Keep `Eligible` / `Check reqs` / `Not eligible` from `evaluation.eligibility.status`.
   - If `opp.open_to_pakistan === "no"` (e.g., DAAD RISE), ensure the `Not eligible` / `Restricted region` badge is always shown on category pages, while "For you" hides `open_to_pakistan === "no"` items.
3. **Schedule & `deadline_state`:**
   - `dated`: Show exact PKT date/time (`opportunityTiming`), countdown, and status pill (`Open now`, `Closing soon`, `Last day`, `Upcoming`).
   - `rolling`: Show `"No fixed deadline"` / `"Rolling applications"` with posted age.
   - `check_source`: Show `"Deadline not listed — confirm on the official page"` (never `"Open now"`).
   - `closed_season`: Show `"Season closed — check official page for next cycle"`.
4. **`cost_kind` Chip:**
   - `free_programme` -> `"Free"` (or `"Free to apply"` for scholarships/research).
   - `free_to_apply` (jobs/internships) -> `"Free to apply"` (never bare `"Free"`).
   - `paid` -> `"Paid"`.
   - `unknown` -> Omit cost chip (do not guess).
5. **Summary Highlights:**
   - Max **3** concise bullets from `cardPoints(opp)` (`slice(0, 3)`).

---

## 2. Details Sheet (`insight-sheet.tsx`)

1. **Provenance Header:**
   - Show `Source: <source label>` + `Last checked: <relative time>` + `Enrichment` note.
   - If `enrichment_source === "rule_fallback"`, display a quiet factual note: *"Details extracted from source listing (not AI-verified)"* — never imply Gemini verified the listing.
2. **Structured Sections (omit if empty):**
   - **Eligibility:** Country access (`Open to Pakistan` / `Not open to Pakistan` / `Not stated`), rules, work auth, GPA/team size.
   - **Requirements:** Education, experience, required/preferred skills, languages, other requirements.
   - **Compensation:** `cost_kind` label, funding type, `amount_text`, perks.
   - **What we could not verify:** Explicitly list missing critical facts derived from the record (e.g., *"Application deadline not published by source"*, *"Country/Pakistan eligibility not stated"*, *"Compensation/prize not stated"*, *"Full rules hosted on external page (Devpost)"*). If nothing is missing, omit this section.
3. **Map Button Guard:**
   - Keep `mappable` restricted to real in-person venues (`!opp.is_remote` and `!NOT_A_PLACE.test(location)`).

---

## 3. Category Empty States (`empty-state.tsx` + Category Page)

- Instead of a generic *"No opportunities found"*, render:
  - **Title:** *"No open <category> right now"*
  - **Body:** *"Fed by <comma-separated source names for this tab>. The last sync found no open listings matching your filters — check back after the next refresh."*

---

## 4. Epic B Source Trust & Attribution Addendum

- See [architecture-parallel-ingestion.md — Section G](file:///home/alan226/Documents/Wayfind/opportunity-hub/.worktrees/epic-a-trust/docs/architecture-parallel-ingestion.md#L186) for `SOURCE_LABELS` (`Himalayas`, `Jobicy`, `Remote OK`), followed outbound backlink compliance (no `nofollow` on Remote OK), `"unknown"` remote eligibility handling, and `opendata.com.pk` curated research rules.
