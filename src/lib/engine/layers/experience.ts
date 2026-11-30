import {
  EDUCATION_RANK,
  type LayerScore,
  type NormalizedOpportunityContext,
  type NormalizedUser,
  type SeniorityTier,
  type SkillsLayerScore,
} from "../types";
import { classifyCourseDifficulty } from "./skills";

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const round1 = (v: number) => Math.round(v * 10) / 10;

const SENIORITY_RANK: Record<SeniorityTier, number> = {
  beginner: 0,
  intern: 1,
  entry: 2,
  mid: 3,
  senior: 4,
  lead: 5,
};

const FIELD_FAMILIES: Array<string[]> = [
  ["computer science", "software engineering", "artificial intelligence", "data science", "information technology", "computer engineering", "cybersecurity"],
  ["electrical engineering", "computer engineering", "robotics", "engineering"],
  ["mathematics", "data science", "computer science", "physics"],
  ["business", "finance", "economics", "management"],
];

function fieldMatches(reqField: string, userFields: Set<string>): number {
  const low = reqField.toLowerCase().trim();
  if (!low) return 0;
  for (const uf of userFields) {
    if (uf === low || uf.includes(low) || low.includes(uf)) return 1.0;
  }
  if (/\b(stem|technical|related|computing)\b/i.test(low) && userFields.size > 0) return 0.9;
  for (const fam of FIELD_FAMILIES) {
    const reqInFam = fam.some((f) => low.includes(f) || f.includes(low));
    const userInFam = [...userFields].some((uf) => fam.includes(uf));
    if (reqInFam && userInFam) return 0.75;
  }
  return 0;
}

/**
 * LAYER 4 — EXPERIENCE, LEVEL & EDUCATION FIT
 * Evaluates experience years / seniority alignment (60%) and education level & field fit (40%).
 */
export function scoreExperienceLayer(
  user: NormalizedUser,
  ctx: NormalizedOpportunityContext,
  maxWeight: number,
  skillsScore?: SkillsLayerScore,
): LayerScore {
  const { opp, structured } = ctx;
  const req = structured.requirements;
  const cls = structured.classification;

  // Courses: evaluate course difficulty against the user's actual skill maturity
  // (do not reward basic/beginner courses for users who already have solid skills).
  if (opp.category === "courses" && req.min_experience_years === null) {
    const diff = classifyCourseDifficulty(user, ctx);
    let courseLevelRatio: number;
    let note: string | null = null;

    if (diff.userIsSkilled) {
      if (diff.isGeneralIntro) {
        courseLevelRatio = 0.1;
      } else if (diff.isIntermediateOrHigher) {
        if (cls.experience_level === "senior" || cls.experience_level === "lead") {
          courseLevelRatio = diff.userIsExperienced ? 1.0 : 0.72;
          note = "Advanced level";
        } else {
          courseLevelRatio = 1.0;
          note = "Intermediate level";
        }
      } else if (diff.isBasicBeginner) {
        // Only give partial credit if the beginner course cleanly targets a brand-new missing skill
        const isFocusedNewGap =
          skillsScore !== undefined && skillsScore.matchedGaps.length > 0 && skillsScore.ratio >= 0.72;
        courseLevelRatio = isFocusedNewGap ? (diff.userIsExperienced ? 0.55 : 0.72) : 0.15;
      } else {
        courseLevelRatio = 0.95;
      }
    } else {
      if (diff.isBasicBeginner) {
        courseLevelRatio = 1.0;
        note = "Beginner friendly";
      } else if (diff.isIntermediateOrHigher) {
        const isAdvanced = cls.experience_level === "senior" || cls.experience_level === "lead";
        courseLevelRatio = isAdvanced ? 0.35 : 0.72;
        note = isAdvanced ? "Advanced level" : "Intermediate level";
      } else {
        courseLevelRatio = 0.9;
      }
    }

    return {
      earned: round1(courseLevelRatio * maxWeight),
      max: maxWeight,
      ratio: round1(courseLevelRatio * 100) / 100,
      note,
    };
  }

  // 1. Experience years / seniority fit (60%)
  let expRatio = 0.7;
  let expNote: string | null = null;

  if (req.min_experience_years !== null) {
    const min = req.min_experience_years;
    const max = req.max_experience_years ?? min + 4;
    if (user.experienceYears >= min && user.experienceYears <= max) {
      expRatio = 1.0;
      expNote = `Fits ${min}${req.max_experience_years ? `–${req.max_experience_years}` : "+"} yrs experience`;
    } else if (user.experienceYears < min) {
      const gap = min - user.experienceYears;
      expRatio = gap <= 1 ? 0.75 : gap <= 2 ? 0.45 : 0.15;
    } else {
      const over = user.experienceYears - max;
      expRatio = over <= 2 ? 0.8 : 0.5;
    }
  } else if (cls.experience_level === "any") {
    expRatio = 0.85;
  } else {
    const reqRank = SENIORITY_RANK[cls.experience_level];
    const userRank = SENIORITY_RANK[user.seniority];
    const diff = Math.abs(reqRank - userRank);

    if (user.userType === "student" && (cls.experience_level === "intern" || cls.experience_level === "beginner" || cls.experience_level === "entry")) {
      expRatio = 1.0;
      expNote = cls.experience_level === "beginner" ? "Beginner friendly" : `Fits ${cls.experience_level} level`;
    } else if (diff === 0) {
      expRatio = 1.0;
      expNote = `Fits ${cls.experience_level} level`;
    } else if (diff === 1) {
      expRatio = 0.8;
    } else if (diff === 2) {
      expRatio = 0.45;
    } else {
      expRatio = 0.15;
    }
  }

  // Slight boost if student matches explicit beginner-friendly tag
  if (user.userType === "student" && opp.tags.includes("beginner friendly")) {
    expRatio = Math.max(expRatio, 0.95);
    if (!expNote) expNote = "Beginner friendly";
  }

  // 2. Education level & field fit (40%)
  const reqEduRank = EDUCATION_RANK[req.education_level] ?? -1;
  let eduLevelRatio = 0.75;
  let eduNote: string | null = null;

  if (reqEduRank > 0 && user.educationRank >= 0) {
    const gap = reqEduRank - user.educationRank;
    if (gap <= 0) {
      eduLevelRatio = 1.0;
      eduNote = `Meets ${req.education_level.replace("_", " ")} requirement`;
    } else if (gap === 1) {
      eduLevelRatio = 0.55;
    } else {
      eduLevelRatio = 0.15;
    }
  } else if (req.enrollment_required === true && user.isCurrentlyEnrolled) {
    eduLevelRatio = 1.0;
    eduNote = "Open to current students";
  }

  let eduFieldRatio = 0.75;
  if (req.education_fields.length > 0) {
    if (user.educationFields.size > 0) {
      const best = Math.max(...req.education_fields.map((f) => fieldMatches(f, user.educationFields)));
      eduFieldRatio = best > 0 ? best : 0.35;
      if (best >= 0.75 && !eduNote) {
        eduNote = `Matches ${req.education_fields[0]} background`;
      }
    } else {
      eduFieldRatio = 0.55;
    }
  }

  const eduRatio = clamp01(eduLevelRatio * 0.6 + eduFieldRatio * 0.4);
  const ratio = clamp01(expRatio * 0.6 + eduRatio * 0.4);

  return {
    earned: round1(ratio * maxWeight),
    max: maxWeight,
    ratio: round1(ratio * 100) / 100,
    note: expNote ?? eduNote,
  };
}
