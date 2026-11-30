import "server-only";
import { tool } from "@langchain/core/tools";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getAllowedCategories } from "@/lib/categories";
import { buildMatcher, COURSE_MIN_MATCH_SCORE } from "@/lib/matching";
import {
  getDbDeadlineCutoff,
  isOpportunityExpired,
  isOpportunityStale,
} from "@/lib/opportunity-trust";
import { parseStructuredDescription, structuredToReadableText } from "@/lib/opportunity-schema";
import { getTopMatches } from "@/lib/queries";
import { CATEGORIES, type Category, type Opportunity, type Profile } from "@/lib/types";

export type AttachedOpportunity = Opportunity & { score?: number; reasons?: string[] };

type ToolDeps = {
  supabase: SupabaseClient;
  profile: Profile;
  attachedOpportunity?: AttachedOpportunity | null;
};

function compactOpportunity(
  o: Opportunity,
  score: number,
  reasons: string[],
  includeSnippet = true,
) {
  const structured = parseStructuredDescription(o.description);
  const snippet = structured ? structured.summary.slice(0, 260) : o.description?.slice(0, 260);
  return {
    id: o.id,
    title: o.title,
    organization: o.organization,
    category: o.category,
    score,
    reasons: reasons.slice(0, 3),
    location: o.location,
    is_remote: o.is_remote,
    is_free: o.is_free,
    reward: o.reward,
    deadline: o.deadline,
    tags: o.tags.slice(0, 8),
    url: o.url,
    ...(includeSnippet && snippet ? { snippet } : {}),
  };
}

/**
 * Creates all Wayfind Assistant database tools scoped strictly to the signed-in user.
 * Uses the user's Supabase client so Row Level Security (RLS) is always enforced.
 */
export function createWayfindTools({ supabase, profile, attachedOpportunity }: ToolDeps) {
  const matcher = buildMatcher(profile);
  const allowedCategories = getAllowedCategories(profile.preferred_categories);
  const allowedSet = new Set<Category>(allowedCategories);

  // 1. Search opportunities dynamically across categories, keywords, remote/free, deadlines
  const searchOpportunities = tool(
    async ({ category, query, remote_only, free_only, closing_within_days, limit }) => {
      if (category && !allowedSet.has(category)) {
        return JSON.stringify({
          error: `The '${category}' category is not enabled in the user's portal settings.`,
          allowed_categories: allowedCategories,
          total_found: 0,
          showing: 0,
          opportunities: [],
        });
      }

      const pktDateCutoff = getDbDeadlineCutoff();
      const maxRows = Math.min(Math.max(limit ?? 6, 1), 8);

      let dbQuery = supabase
        .from("opportunities")
        .select("*")
        .or(`deadline.is.null,deadline.gte.${pktDateCutoff}`)
        .or(`ends_at.is.null,ends_at.gte.${pktDateCutoff}`)
        .limit(400);

      if (category) dbQuery = dbQuery.eq("category", category);
      else dbQuery = dbQuery.in("category", allowedCategories);
      if (remote_only) dbQuery = dbQuery.eq("is_remote", true);
      if (free_only) dbQuery = dbQuery.eq("cost_kind", "free_programme");

      const { data, error } = await dbQuery;
      if (error) return JSON.stringify({ error: "Could not search opportunities right now." });

      const now = Date.now();
      let rows = ((data ?? []) as Opportunity[]).filter(
        (o) => !isOpportunityExpired(o).expired && !isOpportunityStale(o).stale,
      );

      if (closing_within_days && closing_within_days > 0) {
        const cutoff = now + closing_within_days * 86_400_000;
        rows = rows.filter((o) => {
          if (!o.deadline) return false;
          const d = new Date(o.deadline).getTime();
          return d > now && d <= cutoff;
        });
      }

      const keywords = (query ?? "")
        .toLowerCase()
        .split(/[\s,]+/)
        .map((w) => w.trim())
        .filter((w) => w.length >= 2);

      const scored = rows
        .map((o) => {
          const m = matcher(o);
          let keywordHits = 0;
          if (keywords.length > 0) {
            const haystack = [
              o.title,
              o.organization ?? "",
              o.location ?? "",
              o.category,
              o.tags.join(" "),
              o.description?.slice(0, 2500) ?? "",
            ]
              .join(" ")
              .toLowerCase();
            for (const kw of keywords) {
              if (haystack.includes(kw)) keywordHits++;
            }
          }
          return { opp: o, score: m.score, reasons: m.reasons, keywordHits, eligibility: m.eligibility };
        })
        .filter(
          (item) =>
            item.eligibility.status !== "ineligible" &&
            (item.opp.category !== "courses" || item.score >= COURSE_MIN_MATCH_SCORE) &&
            (keywords.length > 0 ? item.keywordHits > 0 : true),
        );

      scored.sort((a, b) => b.keywordHits - a.keywordHits || b.score - a.score);
      const top = scored.slice(0, maxRows).map((x) => compactOpportunity(x.opp, x.score, x.reasons));

      return JSON.stringify({
        total_found: scored.length,
        showing: top.length,
        opportunities: top,
      });
    },
    {
      name: "search_opportunities",
      description:
        "Search open opportunities in the database (internships, jobs, research, hackathons, scholarships, courses, competitions) with optional filters and keywords, ranked by fit to the user's profile.",
      schema: z.object({
        category: z
          .enum(CATEGORIES)
          .optional()
          .describe("Optional category filter: internships, jobs, research, hackathons, scholarships, courses, or competitions."),
        query: z
          .string()
          .optional()
          .describe("Optional search keywords (skills, topic, role, company, or location), e.g. 'python ai' or 'google'."),
        remote_only: z.boolean().optional().describe("Only return remote or online opportunities."),
        free_only: z.boolean().optional().describe("Only return free opportunities."),
        closing_within_days: z
          .number()
          .int()
          .optional()
          .describe("Only return listings whose deadline is within this many days (1 to 365)."),
        limit: z.number().int().optional().describe("Number of results to return (default 6, max 8)."),
      }),
    },
  );

  // 2. Get full details of a specific opportunity (or the currently attached opportunity)
  const getOpportunityDetails = tool(
    async ({ opportunity_id }) => {
      const targetId = opportunity_id?.trim() || attachedOpportunity?.id;
      if (!targetId) {
        return JSON.stringify({ error: "No opportunity_id provided and no listing is currently attached." });
      }

      const [{ data: oppData, error: oppErr }, { data: savedRow }] = await Promise.all([
        supabase.from("opportunities").select("*").eq("id", targetId).maybeSingle(),
        supabase
          .from("saved_opportunities")
          .select("status")
          .eq("user_id", profile.id)
          .eq("opportunity_id", targetId)
          .maybeSingle(),
      ]);

      if (oppErr || !oppData) {
        return JSON.stringify({ error: "Opportunity not found." });
      }
      const opp = oppData as Opportunity;
      if (!allowedSet.has(opp.category)) {
        return JSON.stringify({
          error: "This opportunity belongs to a category not enabled in the user's portal.",
          allowed_categories: allowedCategories,
        });
      }
      const m = matcher(opp);

      const structured = parseStructuredDescription(opp.description);
      return JSON.stringify({
        id: opp.id,
        category: opp.category,
        title: opp.title,
        organization: opp.organization,
        location: opp.location,
        is_remote: opp.is_remote,
        is_free: opp.is_free,
        reward: opp.reward,
        starts_at: opp.starts_at,
        deadline: opp.deadline,
        tags: opp.tags,
        url: opp.url,
        match_score: m.score,
        match_reasons: m.reasons,
        saved_status: (savedRow as { status?: string } | null)?.status ?? null,
        ...(structured
          ? { structured_details: structured, summary: structuredToReadableText(structured).slice(0, 2000) }
          : { description: opp.description?.slice(0, 4500) ?? "" }),
      });
    },
    {
      name: "get_opportunity_details",
      description:
        "Fetch the complete details (full description, dates, eligibility/tags, apply URL, match score, and whether the user saved/applied to it) for a specific opportunity by ID or for the currently selected listing.",
      schema: z.object({
        opportunity_id: z
          .string()
          .optional()
          .describe("UUID of the opportunity. Omit to inspect the currently attached listing."),
      }),
    },
  );

  // 3. Get the user's top precomputed matches (with fallback to live scoring)
  const getTopMatchesTool = tool(
    async ({ category, min_score, limit }) => {
      if (category && !allowedSet.has(category)) {
        return JSON.stringify({
          error: `The '${category}' category is not enabled in the user's portal settings.`,
          allowed_categories: allowedCategories,
          total_available: 0,
          matches: [],
        });
      }

      const maxRows = Math.min(Math.max(limit ?? 6, 1), 10);
      let matches = await getTopMatches(supabase, profile.id, 60, profile).catch(() => []);

      if (matches.length === 0) {
        const pktDateCutoff = getDbDeadlineCutoff();
        const { data } = await supabase
          .from("opportunities")
          .select("*")
          .in("category", allowedCategories)
          .or(`deadline.is.null,deadline.gte.${pktDateCutoff}`)
          .or(`ends_at.is.null,ends_at.gte.${pktDateCutoff}`)
          .limit(200);
        matches = ((data ?? []) as Opportunity[])
          .filter((o) => !isOpportunityExpired(o).expired && !isOpportunityStale(o).stale)
          .map((o) => ({ ...o, ...matcher(o) }))
          .filter((m) => m.eligibility.status !== "ineligible")
          .sort((a, b) => b.score - a.score);
      }

      if (category) matches = matches.filter((m) => m.category === category);
      if (typeof min_score === "number") matches = matches.filter((m) => m.score >= min_score);

      const top = matches.slice(0, maxRows).map((m) => compactOpportunity(m, m.score, m.reasons, false));
      return JSON.stringify({ total_available: matches.length, matches: top });
    },
    {
      name: "get_top_matches",
      description:
        "Fetch the user's highest-scoring matched opportunities across the platform, optionally filtered by category or minimum match score.",
      schema: z.object({
        category: z.enum(CATEGORIES).optional().describe("Optional category filter."),
        min_score: z.number().int().optional().describe("Minimum match score from 0 to 100."),
        limit: z.number().int().optional().describe("Max listings to return (default 6, max 10)."),
      }),
    },
  );

  // 4. Get full user profile (skills, interests, education, experience, goals, AI resume strengths & gaps)
  const getUserProfile = tool(
    async () => {
      return JSON.stringify({
        full_name: profile.full_name,
        user_type: profile.user_type,
        headline: profile.headline,
        current_level: profile.current_level,
        education: profile.education,
        location: profile.location,
        country: profile.country,
        open_to_remote: profile.open_to_remote,
        goals: profile.goals,
        skills: profile.skills,
        interests: profile.interests,
        preferred_categories: allowedCategories,
        allowed_categories: allowedCategories,
        experience: profile.experience,
        resume_summary: profile.resume_summary,
        ai_strengths: profile.ai_profile?.strengths ?? [],
        ai_gaps: profile.ai_profile?.gaps ?? [],
      });
    },
    {
      name: "get_user_profile",
      description:
        "Fetch the user's complete personal profile including education, experience history, skills, interests, career goals, resume summary, and identified strengths/gaps.",
      schema: z.object({}),
    },
  );

  // 5. Get user's saved & applied opportunities
  const getSavedOpportunities = tool(
    async ({ status }) => {
      const { data, error } = await supabase
        .from("saved_opportunities")
        .select("status, created_at, opportunity:opportunities(*)")
        .eq("user_id", profile.id)
        .order("created_at", { ascending: false });

      if (error) return JSON.stringify({ error: "Could not read saved opportunities." });

      const filter = status ?? "all";
      const items = (data ?? [])
        .filter((r) => {
          const opp = r.opportunity as unknown as Opportunity | null;
          return (
            opp &&
            allowedSet.has(opp.category) &&
            !isOpportunityExpired(opp).expired &&
            !isOpportunityStale(opp).stale
          );
        })
        .filter((r) => (filter === "all" ? true : r.status === filter))
        .map((r) => {
          const opp = r.opportunity as unknown as Opportunity;
          const m = matcher(opp);
          return {
            ...compactOpportunity(opp, m.score, m.reasons, false),
            saved_status: r.status,
            saved_at: r.created_at,
          };
        });

      return JSON.stringify({ count: items.length, saved_opportunities: items });
    },
    {
      name: "get_saved_opportunities",
      description:
        "Fetch the opportunities the user has bookmarked (saved) or marked as applied, including their match scores, deadlines, and apply URLs.",
      schema: z.object({
        status: z
          .enum(["saved", "applied", "all"])
          .optional()
          .describe("Filter by 'saved', 'applied', or 'all' (default 'all')."),
      }),
    },
  );

  // 6. Save, mark as applied, or remove an opportunity in saved_opportunities
  const saveOpportunity = tool(
    async ({ opportunity_id, status }) => {
      const targetId = opportunity_id?.trim() || attachedOpportunity?.id;
      if (!targetId) {
        return JSON.stringify({ error: "No opportunity_id provided and no listing is currently attached." });
      }

      const { data: oppData, error: oppErr } = await supabase
        .from("opportunities")
        .select("id, title, organization, category")
        .eq("id", targetId)
        .maybeSingle();
      if (oppErr || !oppData) {
        return JSON.stringify({ error: "Opportunity not found." });
      }
      if (status !== "remove" && !allowedSet.has(oppData.category as Category)) {
        return JSON.stringify({
          error: "This opportunity belongs to a category not enabled in the user's portal.",
          allowed_categories: allowedCategories,
        });
      }

      if (status === "remove") {
        const { error } = await supabase
          .from("saved_opportunities")
          .delete()
          .eq("user_id", profile.id)
          .eq("opportunity_id", targetId);
        if (error) return JSON.stringify({ error: "Could not remove saved opportunity." });
        return JSON.stringify({ ok: true, action: "removed", opportunity: oppData });
      }

      const { error } = await supabase
        .from("saved_opportunities")
        .upsert({ user_id: profile.id, opportunity_id: targetId, status });
      if (error) return JSON.stringify({ error: "Could not update saved opportunity." });

      return JSON.stringify({ ok: true, status, opportunity: oppData });
    },
    {
      name: "save_opportunity",
      description:
        "Bookmark an opportunity as 'saved', mark it as 'applied', or 'remove' it from the user's saved list in the database when the user explicitly asks to save, bookmark, track, or remove a listing.",
      schema: z.object({
        opportunity_id: z
          .string()
          .optional()
          .describe("UUID of the opportunity. Omit to act on the currently attached listing."),
        status: z
          .enum(["saved", "applied", "remove"])
          .describe("Target state: 'saved' to bookmark, 'applied' to mark as applied, or 'remove' to unsave."),
      }),
    },
  );

  // 7. Get recent match notifications
  const getRecentNotifications = tool(
    async ({ unread_only, limit }) => {
      const maxRows = Math.min(Math.max(limit ?? 5, 1), 10);
      let query = supabase
        .from("notifications")
        .select("id, opportunity_id, type, title, body, read_at, created_at, opportunity:opportunities(category)")
        .eq("user_id", profile.id)
        .order("created_at", { ascending: false })
        .limit(Math.max(maxRows * 4, 25));

      if (unread_only) query = query.is("read_at", null);

      const { data, error } = await query;
      if (error) return JSON.stringify({ error: "Could not read notifications." });

      const filtered = (data ?? [])
        .filter((n) => {
          const opp = Array.isArray(n.opportunity) ? n.opportunity[0] : n.opportunity;
          const cat = (opp as { category?: Category } | null)?.category;
          return !cat || allowedSet.has(cat);
        })
        .slice(0, maxRows)
        .map((n) => ({
          id: n.id,
          opportunity_id: n.opportunity_id,
          type: n.type,
          title: n.title,
          body: n.body,
          read_at: n.read_at,
          created_at: n.created_at,
        }));

      return JSON.stringify({ count: filtered.length, notifications: filtered });
    },
    {
      name: "get_recent_notifications",
      description: "Fetch the user's recent opportunity match alerts and notifications.",
      schema: z.object({
        unread_only: z.boolean().optional().describe("Only return unread notifications."),
        limit: z.number().int().optional().describe("Max notifications to return (default 5, max 10)."),
      }),
    },
  );

  return [
    searchOpportunities,
    getOpportunityDetails,
    getTopMatchesTool,
    getUserProfile,
    getSavedOpportunities,
    saveOpportunity,
    getRecentNotifications,
  ];
}
