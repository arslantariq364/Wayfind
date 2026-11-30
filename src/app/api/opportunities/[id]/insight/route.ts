import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { isCategoryAllowed } from "@/lib/categories";
import { generateInsight } from "@/lib/gemini";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { Opportunity, Profile } from "@/lib/types";

export const maxDuration = 120;
const FREE_DAILY_LIMIT = 5;

/**
 * Fingerprint of the profile fields the insight prompt reads. Stored with each cached insight
 * so that editing your profile (new skills, level, goals...) regenerates a stale answer instead
 * of showing one that still says you're missing a skill you've since added.
 */
function profileFingerprint(p: Profile): string {
  const norm = (a?: string[] | null) => [...(a ?? [])].map((x) => x.trim().toLowerCase()).sort();
  const basis = {
    t: p.user_type,
    l: p.current_level ?? "",
    e: p.education ?? "",
    g: p.goals ?? "",
    s: norm(p.skills),
    i: norm(p.interests),
    x: p.experience ?? null,
    loc: p.location ?? "",
  };
  return createHash("sha256").update(JSON.stringify(basis)).digest("hex").slice(0, 16);
}

/** AI "how well does this fit me" — cached per user+opportunity+profile version. Free plan: 5 new insights/day. */
export async function POST(_req: NextRequest, ctx: RouteContext<"/api/opportunities/[id]/insight">) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const [{ data: profile }, { data: opp }, { data: cached }] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    supabase.from("opportunities").select("*").eq("id", id).maybeSingle(),
    supabase
      .from("ai_insights")
      .select("content")
      .eq("user_id", user.id)
      .eq("opportunity_id", id)
      .maybeSingle(),
  ]);
  if (!profile || !opp) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!isCategoryAllowed((opp as Opportunity).category, (profile as Profile).preferred_categories)) {
    return NextResponse.json(
      { error: "This opportunity belongs to a category not enabled in your portal." },
      { status: 403 },
    );
  }
  const fp = profileFingerprint(profile as Profile);
  if (cached) {
    const { _pf, ...content } = cached.content as Record<string, unknown> & { _pf?: string };
    // Older rows have no fingerprint: keep serving them rather than spending quota on them.
    if (!_pf || _pf === fp) return NextResponse.json({ insight: content, cached: true });
  }

  if ((profile as Profile).plan !== "pro") {
    const since = new Date(Date.now() - 86_400_000).toISOString();
    const { count } = await supabase
      .from("ai_insights")
      .select("opportunity_id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .gte("created_at", since);
    if ((count ?? 0) >= FREE_DAILY_LIMIT) {
      return NextResponse.json(
        {
          error: `Free plan includes ${FREE_DAILY_LIMIT} AI insights per day. Your quota resets in 24 hours. Pro subscriptions with unlimited insights are coming soon!`,
          waitlist: true,
          upgrade: false,
        },
        { status: 429 },
      );
    }
  }

  try {
    const insight = await generateInsight(profile as Profile, opp as Opportunity);
    await createAdminClient()
      .from("ai_insights")
      .upsert({
        user_id: user.id,
        opportunity_id: id,
        content: { ...(insight as object), _pf: fp },
        created_at: new Date().toISOString(),
      });
    return NextResponse.json({ insight });
  } catch (err) {
    console.error("insight failed", err);
    return NextResponse.json({ error: "AI insight is unavailable right now" }, { status: 502 });
  }
}
