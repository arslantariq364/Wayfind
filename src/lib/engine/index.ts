import { evaluateEligibility } from "./eligibility";
import { scoreDomainLayer } from "./layers/domain";
import { scoreExperienceLayer } from "./layers/experience";
import { scoreGeographyLayer } from "./layers/geography";
import { classifyCourseDifficulty, scoreSkillsLayer } from "./layers/skills";
import { getStructuredOpportunity, normalizeUser } from "./normalize";
import {
  CATEGORY_WEIGHTS,
  type MatchEvaluation,
  type MatchProfile,
  type MatchTier,
  type MatchableOpportunity,
  type NormalizedUser,
} from "./types";

export * from "./types";
export { normalizeUser, getStructuredOpportunity } from "./normalize";
export { evaluateEligibility } from "./eligibility";

/**
 * Evaluates a single opportunity against an already-normalized user profile across core qualification layers:
 *   Layer 0: Normalization & Pre-Processing
 *   Layer 1: Strict Eligibility Gate (Hard checks -> eligible | conditional | ineligible)
 *   Layer 2: Skills & Technical Depth (or Gap-Closing mode for courses)
 *   Layer 3: Domain, Role & Career Goal Alignment
 *   Layer 4: Experience, Level & Education Fit
 *   Layer 5: Geography, Work Mode & Accessibility
 */
export function evaluateOpportunityForUser(
  user: NormalizedUser,
  opp: MatchableOpportunity,
  nowMs = Date.now(),
): MatchEvaluation {
  const structured = getStructuredOpportunity(opp);
  const ctx = { opp, structured, nowMs };

  // LAYER 1 — Strict Eligibility Gate (runs FIRST, before scoring)
  const eligibility = evaluateEligibility(user, ctx);

  // LAYERS 2–5 — Category-weighted scoring layers
  const weights = CATEGORY_WEIGHTS[opp.category] ?? CATEGORY_WEIGHTS.jobs;
  const skills = scoreSkillsLayer(user, ctx, weights.skills);
  const domain = scoreDomainLayer(user, ctx, weights.domain);
  const experience = scoreExperienceLayer(user, ctx, weights.experience, skills);
  const geography = scoreGeographyLayer(user, ctx, weights.geography);

  const rawScore = Math.max(
    0,
    Math.min(100, Math.round(skills.earned + domain.earned + experience.earned + geography.earned)),
  );

  // Relevance guards: prevent unrelated or overly basic listings from scoring high purely on
  // generic location/remote/category points when skills don't match.
  let adjusted = rawScore;
  if (
    (opp.category === "jobs" || opp.category === "internships") &&
    skills.missingRequired.length >= 1 &&
    skills.matchedRequired.length === 0 &&
    skills.matchedPreferred.length === 0 &&
    skills.ratio < 0.35
  ) {
    adjusted = Math.min(adjusted, 38);
  }

  if (
    (opp.category === "competitions" || opp.category === "hackathons") &&
    skills.missingRequired.length >= 1 &&
    skills.matchedRequired.length === 0 &&
    skills.matchedPreferred.length === 0 &&
    skills.ratio < 0.35
  ) {
    adjusted = Math.min(adjusted, 40);
  }

  if (opp.category === "courses") {
    const hasProfileSignal = user.gapSkills.size > 0 || user.exactSkills.size > 0 || user.domains.size > 0;
    if (hasProfileSignal && skills.matchedGaps.length === 0 && skills.matchedPreferred.length === 0) {
      adjusted = Math.min(adjusted, skills.ratio === 0 ? 30 : 38);
    } else {
      const diff = classifyCourseDifficulty(user, ctx);
      if (diff.userIsSkilled && diff.isGeneralIntro) {
        adjusted = Math.min(adjusted, 48);
      }
    }
  }

  let score: number;
  if (eligibility.status === "ineligible") {
    score = Math.max(0, Math.min(eligibility.scoreCap, Math.round(adjusted * 0.25)));
  } else if (eligibility.status === "conditional") {
    score = Math.max(0, Math.min(eligibility.scoreCap, Math.round(adjusted - eligibility.softPenalty)));
  } else {
    score = Math.max(0, Math.min(100, adjusted));
  }

  const tier: MatchTier =
    eligibility.status === "ineligible"
      ? "ineligible"
      : score >= 70
        ? "strong"
        : score >= 45
          ? "good"
          : "stretch";

  // Build concise, evidence-based reasons (blockers first if ineligible; positive signals + soft warnings otherwise)
  const reasons: string[] = [];
  const addReason = (text: string | null | undefined) => {
    if (!text) return;
    if (reasons.some((r) => r.toLowerCase() === text.toLowerCase())) return;
    reasons.push(text);
  };

  if (eligibility.status === "ineligible") {
    for (const b of eligibility.blockers.slice(0, 2)) {
      addReason(`Not eligible: ${b.detail}`);
    }
    if (skills.matchedRequired.length > 0) addReason(skills.note);
  } else {
    addReason(skills.note);
    addReason(geography.note);
    addReason(domain.note);
    addReason(experience.note);
    if (eligibility.status === "conditional" && eligibility.warnings.length > 0) {
      addReason(`Check: ${eligibility.warnings[0]!.detail}`);
    }
  }

  return {
    score,
    rawScore,
    tier,
    eligibility,
    layers: { skills, domain, experience, geography },
    reasons: reasons.slice(0, 4),
  };
}

/**
 * Compiles a reusable matcher function for a single user profile (Layer 0 runs ONCE).
 */
export function buildLayeredMatcher(profile: MatchProfile) {
  const user = normalizeUser(profile);
  const nowMs = Date.now();
  return function evaluate(opp: MatchableOpportunity): MatchEvaluation {
    return evaluateOpportunityForUser(user, opp, nowMs);
  };
}
