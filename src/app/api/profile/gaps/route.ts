import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { analyzeSkillGaps } from "@/lib/gemini";

const tagList = z
  .array(z.string())
  .default([])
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

const GapsBodySchema = z.object({
  skills: tagList,
  interests: tagList.optional().default([]),
  goals: z.string().max(2000).nullish(),
  user_type: z.enum(["student", "professional"]).optional().default("student"),
  current_level: z.string().max(240).nullish(),
  education: z.string().max(400).nullish(),
});

export function computeProfileGapsHash(input: {
  skills: string[];
  interests: string[];
  goals?: string | null;
  user_type?: string | null;
  current_level?: string | null;
  education?: string | null;
}): string {
  const payload = JSON.stringify({
    skills: [...input.skills].map((s) => s.trim().toLowerCase()).sort(),
    interests: [...input.interests].map((s) => s.trim().toLowerCase()).sort(),
    goals: (input.goals ?? "").trim().toLowerCase(),
    user_type: input.user_type ?? "student",
    current_level: (input.current_level ?? "").trim().toLowerCase(),
    education: (input.education ?? "").trim().toLowerCase(),
  });
  return createHash("sha256").update(payload).digest("hex").slice(0, 24);
}

/**
 * Sends a user's manual skills, interests, and goal to the LLM to determine
 * missing skills (`gaps`) for course recommendations.
 */
export async function POST(request: NextRequest) {
  const parsed = GapsBodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Please provide valid skills or a goal to analyze missing skills." },
      { status: 400 },
    );
  }

  const { skills, interests, goals, user_type, current_level, education } = parsed.data;
  if (skills.length === 0 && interests.length === 0 && !goals?.trim()) {
    return NextResponse.json(
      { error: "Add at least one skill, interest, or goal first." },
      { status: 400 },
    );
  }

  const gaps = await analyzeSkillGaps({
    skills,
    interests,
    goal: goals ?? "",
    user_type,
    current_level: current_level ?? "",
    education: education ?? "",
  });
  const gaps_hash = computeProfileGapsHash({
    skills,
    interests,
    goals,
    user_type,
    current_level,
    education,
  });

  return NextResponse.json({ ok: true, gaps, gaps_hash });
}
