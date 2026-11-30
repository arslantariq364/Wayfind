import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { computeProfileGapsHash } from "@/app/api/profile/gaps/route";
import { deleteUserAccount } from "@/lib/account-deletion";
import { getAllowedCategories } from "@/lib/categories";
import { analyzeSkillGaps } from "@/lib/gemini";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { refreshMatchesForUser } from "@/lib/sync";
import { CATEGORIES, isNotResumeAnalysis, type Profile, type ResumeAnalysis } from "@/lib/types";

const tagList = z
  .array(z.string())
  .transform((items) => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of items) {
      const cleaned = raw.trim().slice(0, 120);
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(key);
    }
    return out;
  });

export const ProfileBodySchema = z.object({
  full_name: z.string().trim().min(1, "Please enter your full name.").max(160),
  user_type: z.enum(["student", "professional"]),
  headline: z.string().max(240).nullish(),
  current_level: z.string().max(240).nullish(),
  education: z.string().max(400).nullish(),
  goals: z.string().max(2000).nullish(),
  location: z.string().max(160).nullish(),
  country: z.string().max(120).nullish(),
  open_to_remote: z.boolean(),
  skills: tagList,
  interests: tagList,
  preferred_categories: z.array(z.enum(CATEGORIES)).min(1, "Select at least one category."),
  experience: z
    .array(z.object({ title: z.string(), organization: z.string(), period: z.string().optional(), summary: z.string().optional() }))
    .max(50)
    .default([]),
  email_notifications: z.boolean().optional(),
  gaps: tagList.optional(),
});

const Body = ProfileBodySchema;

function sameTagSet(a: string[] | undefined, b: string[] | undefined): boolean {
  const sa = new Set((a ?? []).map((x) => x.trim().toLowerCase()).filter(Boolean));
  const sb = new Set((b ?? []).map((x) => x.trim().toLowerCase()).filter(Boolean));
  if (sa.size !== sb.size) return false;
  for (const item of sa) if (!sb.has(item)) return false;
  return true;
}

/** Save profile (onboarding + settings), compute missing skills via LLM when skills/goals change, and recompute matches. */
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = issue?.path?.length ? `${issue.path.join(".")}: ` : "";
    return NextResponse.json(
      { error: issue ? `${field}${issue.message}` : "Invalid profile details. Please review your entries." },
      { status: 400 },
    );
  }
  const { gaps: providedGaps, ...restData } = parsed.data;
  const update = {
    ...restData,
    preferred_categories: getAllowedCategories(restData.preferred_categories),
    onboarded: true,
  };

  const admin = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : supabase;

  // Load existing ai_profile so we preserve CV analysis fields and only re-run LLM gap analysis
  // when manual skills, interests, or goals have been added or updated.
  let existingAi: ResumeAnalysis | null = null;
  try {
    const { data: existingRow } = await admin.from("profiles").select("ai_profile").eq("id", user.id).maybeSingle();
    const rawAi = (existingRow as { ai_profile?: ResumeAnalysis | null } | null)?.ai_profile ?? null;
    if (rawAi && !isNotResumeAnalysis(rawAi)) {
      existingAi = rawAi;
    }
  } catch {
    // Ignore in minimal unit mocks
  }

  const gapsHash = computeProfileGapsHash({
    skills: update.skills,
    interests: update.interests,
    goals: update.goals,
    user_type: update.user_type,
    current_level: update.current_level,
    education: update.education,
  });

  const knownSet = new Set(update.skills.map((s) => s.toLowerCase()));
  const cvMatchesDraft =
    existingAi !== null &&
    Array.isArray(existingAi.gaps) &&
    existingAi.gaps.length > 0 &&
    (existingAi.gaps_hash === gapsHash ||
      (sameTagSet(existingAi.skills, update.skills) &&
        sameTagSet(existingAi.interests, update.interests) &&
        (existingAi.goal ?? "").trim().toLowerCase() === (update.goals ?? "").trim().toLowerCase()));

  let resolvedGaps: string[];
  if (Array.isArray(providedGaps) && providedGaps.length > 0) {
    resolvedGaps = providedGaps.filter((g) => !knownSet.has(g));
  } else if (cvMatchesDraft && existingAi?.gaps) {
    resolvedGaps = existingAi.gaps.filter((g) => !knownSet.has(g.toLowerCase()));
  } else {
    resolvedGaps = await analyzeSkillGaps({
      skills: update.skills,
      interests: update.interests,
      goal: update.goals ?? "",
      user_type: update.user_type,
      current_level: update.current_level ?? "",
      education: update.education ?? "",
    });
  }

  const nextAiProfile: ResumeAnalysis = {
    ...(existingAi ?? {}),
    ...(existingAi?.is_resume !== undefined ? { is_resume: existingAi.is_resume } : {}),
    full_name: existingAi?.full_name || update.full_name,
    headline: existingAi?.headline ?? update.headline ?? "",
    user_type: update.user_type,
    current_level: update.current_level ?? existingAi?.current_level ?? "",
    education: update.education ?? existingAi?.education ?? "",
    location: update.location ?? existingAi?.location ?? "",
    country: update.country ?? existingAi?.country ?? "",
    goal: update.goals ?? existingAi?.goal ?? "",
    skills: update.skills,
    interests: update.interests,
    gaps: resolvedGaps,
    gaps_hash: gapsHash,
  };

  const profilePayload = {
    id: user.id,
    email: user.email ?? null,
    ...update,
    ai_profile: nextAiProfile,
  };

  const { data: savedRows, error } = await admin
    .from("profiles")
    .upsert(profilePayload, { onConflict: "id" })
    .select("*");
  if (error) {
    console.error("profile save error:", error);
    return NextResponse.json({ error: error.message || "Failed to save profile" }, { status: 500 });
  }

  const profile = (savedRows && savedRows.length > 0 ? savedRows[0] : profilePayload) as Profile;

  let stats = { matches: 0, notified: 0 };
  try {
    stats = await refreshMatchesForUser(admin, profile as Profile);
  } catch (err) {
    console.error("match refresh failed", err);
  }
  const res = NextResponse.json({ ok: true, ...stats, gaps: resolvedGaps });
  res.cookies.set("wayfind_onboarded", "1", {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });
  return res;
}

/** Permanently delete current user account and all personal data. */
export async function DELETE() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const result = await deleteUserAccount(user.id);
  if (!result.success) {
    return NextResponse.json({ error: result.error ?? "Failed to delete account" }, { status: 500 });
  }

  // Sign out user session
  await supabase.auth.signOut().catch(() => {});

  const res = NextResponse.json({ ok: true, message: "Account deleted successfully" });
  res.cookies.set("wayfind_onboarded", "", {
    path: "/",
    maxAge: 0,
  });
  return res;
}
