import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAllowedCategories, isCategoryAllowed } from "./categories";
import { buildMatcher, COURSE_MIN_MATCH_SCORE, type MatchEvaluation } from "./matching";
import {
  getDbDeadlineCutoff,
  isOpportunityExpired,
  isOpportunityStale,
  validateApplicationUrl,
} from "./opportunity-trust";
import type { Category, Opportunity, Profile } from "./types";

export type ScoredOpportunity = Opportunity & {
  score: number;
  reasons: string[];
  evaluation?: MatchEvaluation;
};
export type SavedStatus = "saved" | "applied";

function extractJoinedCategory(opportunity: unknown): Category | null {
  const row = Array.isArray(opportunity) ? opportunity[0] : opportunity;
  if (row && typeof row === "object" && "category" in row && typeof (row as { category?: unknown }).category === "string") {
    return (row as { category: Category }).category;
  }
  return null;
}

export async function getSavedMap(supabase: SupabaseClient, userId: string, profile?: Profile) {
  if (profile) {
    const allowedSet = new Set(getAllowedCategories(profile.preferred_categories));
    const { data } = await supabase
      .from("saved_opportunities")
      .select("opportunity_id, status, opportunity:opportunities(category)")
      .eq("user_id", userId);
    const filtered = (data ?? []).filter((r) => {
      const cat = extractJoinedCategory((r as { opportunity?: unknown }).opportunity);
      return !cat || allowedSet.has(cat);
    });
    return Object.fromEntries(filtered.map((r) => [r.opportunity_id, r.status as SavedStatus])) as Record<string, SavedStatus>;
  }
  const { data } = await supabase.from("saved_opportunities").select("opportunity_id, status").eq("user_id", userId);
  return Object.fromEntries((data ?? []).map((r) => [r.opportunity_id, r.status as SavedStatus])) as Record<string, SavedStatus>;
}

/** Count of AI fit insights created by this user in the past 24 hours (for free-plan quota display). */
export async function getDailyInsightsUsed(supabase: SupabaseClient, userId: string): Promise<number> {
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const { count } = await supabase
    .from("ai_insights")
    .select("opportunity_id", { count: "exact", head: true })
    .eq("user_id", userId)
    .gte("created_at", since);
  return count ?? 0;
}

export type CategoryFilters = {
  q?: string;
  sort?: "match" | "deadline" | "newest";
  mode?: "remote" | "onsite";
  remote?: boolean;
  free?: boolean;
  reward?: boolean;
  strong?: boolean;
  eligible?: boolean;
  local?: boolean;
  soon?: boolean;
  page?: number;
};

export const PAGE_SIZE = 24;

/**
 * Columns the cards, the matcher and the insight sheet actually use. Internal ingestion
 * bookkeeping (raw_sources, dedupe_keys, source_description, hashes...) is left in the DB
 * instead of being shipped to every page view.
 */
export const LISTING_COLUMNS =
  "id, source, category, title, organization, description, url, logo_url, location, is_remote, is_free, cost_kind, deadline_state, reward, tags, starts_at, ends_at, deadline, posted_at, created_at, updated_at, last_seen_at, open_to_pakistan";

/** All open listings in a category, scored for this user in-process, filtered deterministically, and sorted. */
export async function listCategory(
  supabase: SupabaseClient,
  profile: Profile,
  category: Category,
  f: CategoryFilters,
) {
  if (!isCategoryAllowed(category, profile.preferred_categories)) {
    return { total: 0, page: 1, pages: 1, items: [] as ScoredOpportunity[] };
  }

  const pktDateCutoff = getDbDeadlineCutoff();
  const nowMs = Date.now();
  const page = Math.max(1, f.page ?? 1);
  const sort = f.sort ?? "match";
  const mode = f.mode ?? (f.remote ? "remote" : undefined);

  const buildBase = () => {
    let q = supabase
      .from("opportunities")
      .select(LISTING_COLUMNS, { count: "exact" })
      .eq("category", category)
      .or(`deadline.is.null,deadline.gte.${pktDateCutoff}`)
      .or(`ends_at.is.null,ends_at.gte.${pktDateCutoff}`);

    if (f.q) {
      const clean = f.q.replace(/[%,()]/g, " ").trim();
      if (clean) q = q.or(`title.ilike.%${clean}%,organization.ilike.%${clean}%,location.ilike.%${clean}%`);
    }
    if (f.remote && !f.mode) q = q.eq("is_remote", true);
    if (f.free) q = q.eq("cost_kind", "free_programme");
    return q;
  };

  const evaluate = buildMatcher(profile);

  // Load all active rows in deterministic 1000-row chunks without silent truncation.
  const allRows: Opportunity[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await buildBase()
      .order("deadline", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: false })
      .range(from, from + 999);
    if (error) throw error;
    const chunk = (data ?? []) as Opportunity[];
    allRows.push(...chunk);
    if (chunk.length < 1000) break;
  }

  let rows: ScoredOpportunity[] = allRows
    .filter((o) => !isOpportunityExpired(o).expired && !isOpportunityStale(o).stale && (!o.url || validateApplicationUrl(o.url).valid))
    .map((o) => {
      const evaluation = evaluate(o);
      return { ...o, score: evaluation.score, reasons: evaluation.reasons, evaluation };
    })
    .filter(
      (o) =>
        o.evaluation?.eligibility.status !== "ineligible" &&
        (category !== "courses" || o.score >= COURSE_MIN_MATCH_SCORE),
    );

  if (mode === "remote") {
    rows = rows.filter((o) => o.is_remote || /\b(remote|online|virtual|worldwide|global|anywhere)\b/i.test(o.location ?? ""));
  } else if (mode === "onsite") {
    rows = rows.filter((o) => !o.is_remote && !/\b(remote|online|virtual)\b/i.test(o.location ?? ""));
  }

  if (f.strong) {
    rows = rows.filter((o) => o.score >= 70);
  }

  if (f.eligible) {
    rows = rows.filter((o) => o.evaluation?.eligibility.status === "eligible");
  }

  if (f.reward) {
    rows = rows.filter((o) => {
      if (o.reward && o.reward.trim().length > 0 && !/^(none|unpaid|n\/a|-)$/i.test(o.reward.trim())) return true;
      return /\b(paid|stipend|salary|funded|fellowship|grant|prize|bounty|\$\d|pkr|usd|eur)\b/i.test(
        `${o.title} ${o.description ?? ""}`,
      );
    });
  }

  if (f.local) {
    const userCity = profile.location?.trim().toLowerCase() || "";
    const userCountry = profile.country?.trim().toLowerCase() || "";
    rows = rows.filter((o) => {
      const locText = `${o.location ?? ""} ${(o.tags ?? []).join(" ")} ${o.title} ${o.organization ?? ""}`.toLowerCase();
      const matchCity = userCity.length >= 3 && locText.includes(userCity);
      const matchCountry = userCountry.length >= 3 && locText.includes(userCountry);
      return matchCity || matchCountry || (!userCountry && o.location && !o.is_remote);
    });
  }

  if (f.soon) {
    const windowMs = 30 * 86_400_000;
    rows = rows.filter((o) => {
      const target = o.deadline ?? o.starts_at;
      if (!target) return false;
      const diff = +new Date(target) - nowMs;
      return diff > 0 && diff <= windowMs;
    });
  }

  if (sort === "deadline") {
    rows.sort((a, b) => {
      if (a.deadline && b.deadline) return +new Date(a.deadline) - +new Date(b.deadline);
      if (a.deadline) return -1;
      if (b.deadline) return 1;
      return +new Date(b.created_at) - +new Date(a.created_at);
    });
  } else if (sort === "newest") {
    rows.sort((a, b) => {
      const pa = a.posted_at ? +new Date(a.posted_at) : 0;
      const pb = b.posted_at ? +new Date(b.posted_at) : 0;
      if (pa !== pb) return pb - pa;
      return +new Date(b.created_at) - +new Date(a.created_at);
    });
  } else {
    rows.sort((a, b) => {
      const eligOrder = (s?: string) => (s === "eligible" ? 2 : s === "conditional" ? 1 : 0);
      const ea = eligOrder(a.evaluation?.eligibility.status);
      const eb = eligOrder(b.evaluation?.eligibility.status);
      if (ea !== eb && (ea === 0 || eb === 0)) return eb - ea;
      return b.score - a.score;
    });
  }

  const total = rows.length;
  return {
    total,
    page,
    pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    items: rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
  };
}

/** Stored matches (computed at onboarding / sync) joined with listings. */
export async function getTopMatches(supabase: SupabaseClient, userId: string, limit = 60, profile?: Profile) {
  // Rather than querying `.limit(limit)` directly on the database (which prematurely clips
  // rows before in-memory filtering for expired, stale, invalid URL, or eligibility),
  // we fetch a sufficiently large pool, filter active opportunities first, and then return the top `limit` items.
  const fetchLimit = Math.max(limit * 3, 300);
  const { data, error } = await supabase
    .from("user_matches")
    .select(`score, reasons, opportunity:opportunities(${LISTING_COLUMNS})`)
    .eq("user_id", userId)
    .order("score", { ascending: false })
    .limit(fetchLimit);
  if (error) throw error;
  const allowedSet = profile ? new Set(getAllowedCategories(profile.preferred_categories)) : null;
  const evaluate = profile ? buildMatcher(profile) : null;
  const items = (data ?? [])
    .filter((r) => r.opportunity)
    .map((r) => {
      const opp = r.opportunity as unknown as Opportunity;
      if (evaluate) {
        const evaluation = evaluate(opp);
        return { ...opp, score: evaluation.score, reasons: evaluation.reasons, evaluation } as ScoredOpportunity;
      }
      return { ...opp, score: r.score, reasons: r.reasons } as ScoredOpportunity;
    })
    .filter(
      (o) =>
        (!allowedSet || allowedSet.has(o.category)) &&
        !isOpportunityExpired(o).expired &&
        !isOpportunityStale(o).stale &&
        (!o.url || validateApplicationUrl(o.url).valid) &&
        o.open_to_pakistan !== "no" &&
        (o.category !== "courses" || o.score >= COURSE_MIN_MATCH_SCORE) &&
        (!o.evaluation || o.evaluation.eligibility.status !== "ineligible"),
    );

  if (evaluate) {
    items.sort((a, b) => b.score - a.score);
  }
  return items.slice(0, limit);
}
