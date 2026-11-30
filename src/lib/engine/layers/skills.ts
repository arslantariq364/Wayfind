import { extractTags } from "@/lib/skills";
import {
  BROAD_COURSE_UMBRELLA_SET,
  canonicalizeSkill,
  extractConcreteSkills,
  isDomainSkill,
  matchesSkillInText,
  scoreSkillMatch,
  tokenizeKeywords,
} from "../skills-graph";
import type { NormalizedOpportunityContext, NormalizedUser, SkillsLayerScore } from "../types";

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const round1 = (v: number) => Math.round(v * 10) / 10;

const NON_SKILL_COURSE_TAGS = new Set([
  "beginner friendly",
  "pakistan",
  "punjab",
  "lahore",
  "karachi",
  "islamabad",
  "peshawar",
  "hyderabad",
  "faisalabad",
  "multan",
  "rawalpindi",
  "quetta",
  "topi",
  "university",
  "online",
  "remote",
  "free",
  "worldwide",
  "global",
  "startups",
  "founder",
  "open source",
  "software",
  "internship",
  "hackathon",
  "ctf",
  "phd",
]);

/** Broad non-technical umbrella labels from VOCAB that are domains rather than concrete programming tools. */
const UMBRELLA_DOMAIN_TAGS = new Set([
  "engineering",
  "research",
  "business",
  "healthcare",
  "education",
  "sustainability",
  "product",
  "marketing",
  "sales",
  "finance",
  "customer support",
  "writing",
]);

const PROGRAMMING_LANGUAGES = new Set([
  "python",
  "javascript",
  "typescript",
  "c++",
  "java",
  "c#",
  "go",
  "rust",
  "kotlin",
  "swift",
  "php",
  "ruby",
]);

const GENERAL_INTRO_RE =
  /\b(introduction to computer science|intro to computer science|cs50x|programming for beginners|coding for beginners|responsive web design|learn html and css|intro(?:duction)? to programming|computer science 101|coding fundamentals|digital literacy)\b/i;

const BASIC_BEGINNER_TITLE_RE =
  /\b(for beginners|from scratch|getting started|get started|basics of|101|describe\b.+\bconcepts?|what is\b)\b/i;

/** Proprietary enterprise low-code / IT-admin products that should never be recommended as general SWE/AI courses. */
const PROPRIETARY_ADMIN_COURSE_RE =
  /\b(copilot studio|dataverse|power apps|power automate|power platform|power pages|dynamics 365|sharepoint|microsoft teams|intune|microsoft purview|microsoft sentinel|microsoft defender|windows server|exchange online)\b/i;

/** Deep Azure-only infrastructure sub-services that should only rank high if the user specifically targets Azure. */
const AZURE_DEEP_SUBSERVICE_RE =
  /\b(azure service bus|azure event grid|azure cosmos db|azure databricks|azure synapse|azure logic apps|azure app service|azure functions|azure key vault|azure monitor|azure virtual desktop|azure stack|microsoft entra|bicep|arm templates)\b/i;

/** Specific language/framework course patterns: only recommend if the user targets or uses that stack. */
const FOREIGN_STACK_COURSE_RULES: Array<{ re: RegExp; allowed: string[] }> = [
  { re: /\b(asp\.?net|dotnet|\.net core|c#|visual studio)\b/i, allowed: ["c#", ".net", "aspnet"] },
  { re: /\b(ruby on rails|\brails\b|\bruby\b)\b/i, allowed: ["ruby", "rails"] },
  { re: /\b(laravel|\bphp\b)\b/i, allowed: ["php", "laravel"] },
  { re: /\b(flutter|dart)\b/i, allowed: ["flutter", "mobile"] },
  { re: /\b(swift|swiftui|\bios\b|xcode)\b/i, allowed: ["swift", "ios", "mobile"] },
  { re: /\b(kotlin|jetpack compose|android studio)\b/i, allowed: ["kotlin", "android", "mobile"] },
  { re: /\b(unity|unreal engine)\b/i, allowed: ["unity", "unreal", "gaming"] },
  { re: /\b(spring boot|java ee)\b/i, allowed: ["java", "spring"] },
  { re: /\b(\brust\b|cargo)\b/i, allowed: ["rust"] },
  { re: /\b(golang|go programming)\b/i, allowed: ["go"] },
];

export type CourseDifficultyInfo = {
  isGeneralIntro: boolean;
  isBasicBeginner: boolean;
  isIntermediateOrHigher: boolean;
  userIsSkilled: boolean;
  userIsExperienced: boolean;
};

/** Classifies whether a course is basic/introductory vs intermediate relative to the user's skill maturity. */
export function classifyCourseDifficulty(
  user: NormalizedUser,
  ctx: NormalizedOpportunityContext,
): CourseDifficultyInfo {
  const { opp, structured } = ctx;
  const clsLevel = structured.classification.experience_level;
  const desc = opp.description ?? "";

  const isGeneralIntro = GENERAL_INTRO_RE.test(opp.title);
  const explicitIntermediate =
    clsLevel === "mid" ||
    clsLevel === "senior" ||
    clsLevel === "lead" ||
    /\bLevel:\s*(?:Intermediate|Advanced)\b/i.test(desc);
  const explicitBeginner =
    clsLevel === "beginner" ||
    opp.tags.includes("beginner friendly") ||
    /\bLevel:\s*Beginner\b/i.test(desc);

  const isIntermediateOrHigher = explicitIntermediate && !isGeneralIntro;
  const isBasicBeginner =
    isGeneralIntro || (!isIntermediateOrHigher && (explicitBeginner || BASIC_BEGINNER_TITLE_RE.test(opp.title)));

  const userIsExperienced =
    user.exactSkills.size >= 8 ||
    user.experienceYears >= 2 ||
    user.seniority === "mid" ||
    user.seniority === "senior" ||
    user.seniority === "lead";
  const userIsSkilled =
    userIsExperienced ||
    user.exactSkills.size >= 4 ||
    user.experienceYears >= 0.5 ||
    user.seniority !== "beginner";

  return {
    isGeneralIntro,
    isBasicBeginner,
    isIntermediateOrHigher,
    userIsSkilled,
    userIsExperienced,
  };
}

function extractRawCourseContent(description: string | null | undefined): string {
  if (!description) return "";
  const trimmed = description.trim();
  // Structured JSON descriptions are already unpacked into `structured.summary/highlights/deliverables`.
  if (trimmed.startsWith("{")) return "";
  // Drop the "Eligibility & Audience" section so prerequisite mentions aren't mistaken for taught skills.
  return trimmed.replace(/(?:^|\n)##?\s*Eligibility[^\n]*\n[\s\S]*?(?=\n##?\s|$)/gi, "\n");
}

/**
 * Gap-driven course scoring:
 *   1. Direct matches against the user's missing skills (`user.gapSkills`) in title, taught metadata, or course body.
 *   2. Broader parent domains of missing skills (`user.gapDomains`, e.g. "cloud" when missing "aws").
 *   3. Unlearned learning interests (`user.learningInterests`, primary fallback when no CV gaps exist).
 *   4. Deprioritizes redundant courses that only teach skills the user already knows, while rewarding prerequisite readiness.
 */
function scoreCourseSkillsLayer(
  user: NormalizedUser,
  ctx: NormalizedOpportunityContext,
  maxWeight: number,
): SkillsLayerScore {
  const { opp, structured } = ctx;
  const reqSkills = structured.requirements.required_skills;
  const prefSkills = structured.requirements.preferred_skills;

  const isSkillTag = (t: string) =>
    Boolean(t) && !NON_SKILL_COURSE_TAGS.has(t) && !BROAD_COURSE_UMBRELLA_SET.has(t);
  const skillTags = opp.tags.map(canonicalizeSkill).filter(isSkillTag);
  const domainTags = structured.classification.domains.map(canonicalizeSkill).filter(isSkillTag);
  const prefTags = prefSkills.map(canonicalizeSkill).filter(isSkillTag);

  const titleText = opp.title;
  const primaryText = [
    opp.title,
    ...skillTags,
    ...domainTags,
    ...prefTags,
    structured.summary,
    ...structured.highlights,
    ...structured.deliverables_or_tasks,
  ]
    .filter(Boolean)
    .join(" \n ");
  const rawBodyText = extractRawCourseContent(opp.description);
  const fullCourseText = `${primaryText}\n${rawBodyText}`;

  const zeroCourseResult = (): SkillsLayerScore => ({
    earned: 0,
    max: maxWeight,
    ratio: 0,
    note: null,
    matchedRequired: [],
    missingRequired: [],
    matchedPreferred: [],
    matchedGaps: [],
    requiredCoverage: null,
  });

  // 0a. Filter out proprietary low-code / enterprise admin product tutorials (Copilot Studio, Dataverse, Teams, etc.)
  if (PROPRIETARY_ADMIN_COURSE_RE.test(fullCourseText)) {
    return zeroCourseResult();
  }

  // 0b. Filter out courses teaching a specific foreign language/framework stack the user neither uses nor targets
  const userTargetAndKnown = new Set<string>([
    ...user.gapSkills,
    ...user.learningInterests,
    ...user.exactSkills,
  ]);
  for (const rule of FOREIGN_STACK_COURSE_RULES) {
    if (rule.re.test(fullCourseText) && !rule.allowed.some((a) => userTargetAndKnown.has(a))) {
      return zeroCourseResult();
    }
  }

  const titleCanonTopics = new Set(
    [...extractConcreteSkills(opp.title), ...extractTags(opp.title)]
      .map(canonicalizeSkill)
      .filter(isSkillTag),
  );
  const taughtTopics = new Set<string>(
    [
      ...skillTags,
      ...domainTags,
      ...prefTags,
      ...extractConcreteSkills(opp.title, structured.summary, ...structured.highlights).map(canonicalizeSkill),
      ...extractTags(opp.title, structured.summary, ...structured.highlights).map(canonicalizeSkill),
    ].filter(isSkillTag),
  );

  // 1. Exact missing skills (`user.gapSkills`) matched against course title -> primary -> body
  const titleGapHits: string[] = [];
  const primaryGapHits: string[] = [];
  const secondaryGapHits: string[] = [];

  for (const gap of user.gapSkills) {
    if (matchesSkillInText(titleText, gap) || titleCanonTopics.has(gap)) {
      titleGapHits.push(gap);
    } else if (taughtTopics.has(gap) || matchesSkillInText(primaryText, gap)) {
      primaryGapHits.push(gap);
    } else if (rawBodyText && matchesSkillInText(rawBodyText, gap)) {
      secondaryGapHits.push(gap);
    }
  }

  const matchedGaps = [...titleGapHits, ...primaryGapHits, ...secondaryGapHits];
  const matchedGapSet = new Set(matchedGaps);

  // 2. Broader parent domains of missing skills (`user.gapDomains`)
  const titleGapDomainHits: string[] = [];
  const matchedGapDomains: string[] = [];
  for (const gd of user.gapDomains) {
    if (matchedGapSet.has(gd)) continue;
    if (matchesSkillInText(titleText, gd) || titleCanonTopics.has(gd)) {
      titleGapDomainHits.push(gd);
      matchedGapDomains.push(gd);
    } else if (taughtTopics.has(gd) || matchesSkillInText(primaryText, gd)) {
      matchedGapDomains.push(gd);
    }
  }
  const matchedGapDomainSet = new Set(matchedGapDomains);

  // 3. Unlearned interests (`user.learningInterests`)
  const titleInterestHits: string[] = [];
  const matchedNewInterests: string[] = [];
  for (const interest of user.learningInterests) {
    if (matchedGapSet.has(interest) || matchedGapDomainSet.has(interest)) continue;
    if (matchesSkillInText(titleText, interest) || titleCanonTopics.has(interest)) {
      titleInterestHits.push(interest);
      matchedNewInterests.push(interest);
    } else if (taughtTopics.has(interest) || matchesSkillInText(primaryText, interest)) {
      matchedNewInterests.push(interest);
    }
  }

  const prereqSet = new Set(
    reqSkills.map(canonicalizeSkill).filter((t) => isSkillTag(t) && !matchedGapSet.has(t)),
  );

  // Count redundancy (excluding prerequisites the user is supposed to know before starting the course)
  let knownTaught = 0;
  let novelTaught = 0;
  for (const t of taughtTopics) {
    if (prereqSet.has(t)) continue;
    if (user.exactSkills.has(t)) knownTaught++;
    else novelTaught++;
  }
  const nonPrereqTotal = knownTaught + novelTaught;
  const knownShare = nonPrereqTotal > 0 ? knownTaught / nonPrereqTotal : 0;

  const diff = classifyCourseDifficulty(user, ctx);
  const hasTitleTargetFocus =
    titleGapHits.length > 0 ||
    (primaryGapHits.length > 0 && (titleGapDomainHits.length > 0 || titleInterestHits.length > 0));

  const exactGapPoints =
    titleGapHits.length * 1.2 +
    primaryGapHits.length * (hasTitleTargetFocus ? 1.05 : 0.85) +
    secondaryGapHits.length * 0.55;

  let ratio: number;
  if (exactGapPoints > 0) {
    // Focused single-skill gap courses (e.g. AWS or Docker in title) earn ~0.85;
    // multi-gap courses scale smoothly toward 1.0 without penalizing focused syllabi.
    ratio = clamp01(0.42 + 0.58 * (1 - Math.exp(-exactGapPoints * 1.15)));
    if (matchedGapDomains.length > 0) {
      ratio = clamp01(ratio + Math.min(0.06, matchedGapDomains.length * 0.03));
    }
    if (diff.userIsSkilled) {
      if (diff.isGeneralIntro) {
        // Never score Coding 101 / CS50x high for someone who already codes
        ratio *= 0.35;
      } else if (diff.isBasicBeginner && !hasTitleTargetFocus) {
        // Basic beginner course that doesn't even focus on a missing skill/domain in its title
        ratio *= knownShare >= 0.4 ? 0.45 : 0.6;
      } else if (diff.isBasicBeginner && knownTaught >= 2 && knownShare >= 0.45) {
        // Beginner course heavily overlapping skills the user already knows
        ratio *= 0.6;
      } else if (!hasTitleTargetFocus && nonPrereqTotal >= 3 && knownShare >= 0.6) {
        ratio *= 0.72;
      }
    }
  } else if (matchedGapDomains.length > 0) {
    ratio = Math.min(0.66, 0.48 + (matchedGapDomains.length - 1) * 0.09);
    if (matchedNewInterests.length > 0) {
      ratio = Math.min(0.72, ratio + 0.05);
    }
    if (diff.userIsSkilled && diff.isBasicBeginner) {
      // Deprioritize vague conceptual beginner courses (e.g. "Describe cloud concepts") for skilled users
      ratio *= knownShare >= 0.35 ? 0.45 : 0.72;
    }
  } else if (matchedNewInterests.length > 0) {
    ratio =
      user.gapSkills.size === 0
        ? Math.min(0.9, 0.68 + (matchedNewInterests.length - 1) * 0.11)
        : Math.min(0.58, 0.44 + (matchedNewInterests.length - 1) * 0.07);
    if (diff.userIsSkilled && diff.isGeneralIntro) {
      ratio *= 0.35;
    }
  } else {
    const hasProfileSignal = user.gapSkills.size > 0 || user.exactSkills.size > 0 || user.domains.size > 0;
    if (!hasProfileSignal) {
      ratio = 0.45;
    } else if (knownTaught > 0 && novelTaught === 0) {
      ratio = 0.1;
    } else if (knownTaught > 0) {
      ratio = 0.18;
    } else {
      ratio = 0.0;
    }
  }

  // Dampen deep Azure-only sub-service tutorials (Service Bus, Event Grid, Cosmos DB, Databricks)
  // when the user did not specifically ask for Azure.
  const userWantsAzure =
    user.gapSkills.has("azure") || user.learningInterests.has("azure") || user.exactSkills.has("azure");
  if (!userWantsAzure && AZURE_DEEP_SUBSERVICE_RE.test(fullCourseText)) {
    ratio = matchedGaps.includes("azure") ? ratio : Math.min(0.35, ratio * 0.45);
  }

  // Redundant Git/GitHub lifecycle courses when the user already knows Git
  if (
    matchedGaps.length === 0 &&
    /\bgithub\b/i.test(opp.title) &&
    (user.exactSkills.has("git") || user.exactSkills.has("github"))
  ) {
    ratio = Math.min(ratio, 0.2);
  }

  // Gentle prerequisite readiness tiebreaker when a course closes a gap or matches an interest
  if (matchedGaps.length > 0 || matchedGapDomains.length > 0 || matchedNewInterests.length > 0) {
    const prereqs = [...prereqSet];
    if (prereqs.length > 0) {
      const metCount = prereqs.filter((p) => scoreSkillMatch(p, user.exactSkills, user.expandedSkills) >= 0.65).length;
      const metRatio = metCount / prereqs.length;
      if (metRatio >= 0.5) ratio = clamp01(ratio + 0.04);
      else if (metRatio === 0) ratio = clamp01(ratio - 0.04);
    }
  }

  const matchedPreferred = [...matchedGapDomains, ...matchedNewInterests];
  const note =
    matchedGaps.length > 0
      ? `Closes skill gap${matchedGaps.length > 1 ? "s" : ""}: ${matchedGaps.slice(0, 3).join(", ")}`
      : matchedGapDomains.length > 0
        ? `Builds missing ${matchedGapDomains.slice(0, 2).join(" & ")} foundations`
        : matchedNewInterests.length > 0
          ? `Matches learning interest${matchedNewInterests.length > 1 ? "s" : ""}: ${matchedNewInterests.slice(0, 3).join(", ")}`
          : null;

  return {
    earned: round1(ratio * maxWeight),
    max: maxWeight,
    ratio: round1(ratio * 100) / 100,
    note,
    matchedRequired: [],
    missingRequired: [],
    matchedPreferred: matchedPreferred.slice(0, 6),
    matchedGaps: matchedGaps.slice(0, 6),
    requiredCoverage: null,
  };
}

/**
 * LAYER 2 — SKILLS & TECHNICAL DEPTH
 * Evaluates required skills vs preferred skills with canonical alias & parent-domain credit.
 * For courses, switches to gap-closing mode so learning skills in user.gapSkills / interests is rewarded.
 */
export function scoreSkillsLayer(
  user: NormalizedUser,
  ctx: NormalizedOpportunityContext,
  maxWeight: number,
): SkillsLayerScore {
  const { opp, structured } = ctx;
  const reqSkills = structured.requirements.required_skills;
  const prefSkills = structured.requirements.preferred_skills;

  if (opp.category === "courses") {
    return scoreCourseSkillsLayer(user, ctx, maxWeight);
  }

  // Standard Mode: Category-aware evaluation of concrete technical requirements vs candidate profile
  const isConcreteTechSkill = (raw: string) => {
    const canon = canonicalizeSkill(raw);
    if (!canon || NON_SKILL_COURSE_TAGS.has(canon)) return false;
    if (UMBRELLA_DOMAIN_TAGS.has(canon) && !user.exactSkills.has(canon)) return false;
    return true;
  };

  // Merge stored required_skills with concrete tools extracted live from the title (always required)
  // and from summary/highlights (when stored required_skills has < 2 concrete tools).
  const titleConcreteSkills =
    opp.category === "jobs" || opp.category === "internships"
      ? extractConcreteSkills(opp.title)
      : [];
  const storedConcreteCount = reqSkills
    .map(canonicalizeSkill)
    .filter((s) => isConcreteTechSkill(s) && !isDomainSkill(s)).length;
  const summaryConcreteSkills =
    (opp.category === "jobs" || opp.category === "internships") &&
    storedConcreteCount + titleConcreteSkills.length < 2
      ? extractConcreteSkills(
          structured.summary,
          ...structured.highlights,
          ...structured.deliverables_or_tasks,
        )
      : [];
  const mergedReqRaw = [
    ...new Set([...reqSkills, ...titleConcreteSkills, ...summaryConcreteSkills].map(canonicalizeSkill).filter(Boolean)),
  ];
  // If concrete tools/languages exist alongside their coarse parent domain (e.g. "javascript" + "electron", or "docker" + "devops"),
  // drop redundant coarse domain labels when specific tools in that domain are already present.
  const concreteOnlyReqs = mergedReqRaw.filter((s) => isConcreteTechSkill(s) && !isDomainSkill(s));
  const domainOnlyReqs = mergedReqRaw.filter((s) => isConcreteTechSkill(s) && isDomainSkill(s));
  const concreteReqSkills =
    (opp.category === "jobs" || opp.category === "internships") && concreteOnlyReqs.length >= 2
      ? [...concreteOnlyReqs, ...domainOnlyReqs.slice(0, 1)]
      : mergedReqRaw.filter(isConcreteTechSkill);

  const matchedRequired: string[] = [];
  const missingRequired: string[] = [];
  let reqCreditSum = 0;

  const userHasCodingLang = [...user.exactSkills].some((s) => PROGRAMMING_LANGUAGES.has(s));
  const userIsCoder = userHasCodingLang && (user.hasTechEducation || user.exactSkills.size >= 2);

  // Special handling for Coding Contests (competitions):
  // Multiple programming languages (e.g. "C++, Java, Python, Rust") are alternatives (OR, not AND),
  // and any coder/CS student has foundational algorithmic problem-solving readiness.
  if (opp.category === "competitions") {
    const contestLangs = concreteReqSkills.filter((s) => PROGRAMMING_LANGUAGES.has(canonicalizeSkill(s)));
    const nonLangReqs = concreteReqSkills.filter((s) => !PROGRAMMING_LANGUAGES.has(canonicalizeSkill(s)));

    let langMatched = false;
    for (const lang of contestLangs) {
      const c = scoreSkillMatch(lang, user.exactSkills, user.expandedSkills);
      if (c >= 0.55) {
        matchedRequired.push(lang);
        if (!langMatched) {
          reqCreditSum += 1.0;
          langMatched = true;
        }
      }
    }
    if (contestLangs.length > 0 && !langMatched) {
      missingRequired.push(contestLangs[0]!);
    }

    for (const raw of nonLangReqs) {
      const canon = canonicalizeSkill(raw);
      let c = scoreSkillMatch(raw, user.exactSkills, user.expandedSkills);
      if (c < 0.55 && canon === "algorithms" && userIsCoder) {
        c = langMatched ? 0.9 : 0.8;
      } else if (c < 0.55 && (user.domains.has(canon) || user.learningInterests.has(canon) || user.gapSkills.has(canon))) {
        c = 0.75;
      }
      reqCreditSum += c;
      if (c >= 0.55) matchedRequired.push(raw);
      else missingRequired.push(raw);
    }

    const totalGroups = (contestLangs.length > 0 ? 1 : 0) + nonLangReqs.length;
    const ratio =
      totalGroups > 0
        ? clamp01(reqCreditSum / Math.min(totalGroups, 2))
        : userIsCoder
          ? 0.82
          : 0.35;

    const note =
      matchedRequired.length > 0
        ? `Matches contest stack: ${matchedRequired.slice(0, 3).join(", ")}`
        : missingRequired.length > 0
          ? `Focuses on: ${missingRequired.slice(0, 3).join(", ")}`
          : null;

    return {
      earned: round1(ratio * maxWeight),
      max: maxWeight,
      ratio: round1(ratio * 100) / 100,
      note,
      matchedRequired: matchedRequired.slice(0, 8),
      missingRequired: missingRequired.slice(0, 6),
      matchedPreferred: [],
      matchedGaps: [],
      requiredCoverage: totalGroups > 0 ? round1(clamp01(reqCreditSum / totalGroups) * 100) / 100 : null,
    };
  }

  for (const raw of concreteReqSkills) {
    const canon = canonicalizeSkill(raw);
    let c = scoreSkillMatch(raw, user.exactSkills, user.expandedSkills);
    if (c < 0.55 && canon === "algorithms" && userIsCoder) {
      c = 0.85;
    } else if (
      c < 0.55 &&
      (opp.category === "research" || opp.category === "scholarships" || opp.category === "hackathons" || opp.category === "events") &&
      (user.domains.has(canon) || user.learningInterests.has(canon))
    ) {
      c = 0.78;
    }
    reqCreditSum += c;
    if (c >= 0.55) matchedRequired.push(raw);
    else missingRequired.push(raw);
  }

  // Cap effective denominator so broad multi-track listings (e.g. 6+ extracted tech tags)
  // don't penalize candidates who strongly match 2-3 core technologies.
  const effectiveReqDenom =
    concreteReqSkills.length > 0
      ? Math.min(concreteReqSkills.length, opp.category === "jobs" ? 3 : 2)
      : 0;
  const requiredCoverage =
    effectiveReqDenom > 0 ? clamp01(reqCreditSum / effectiveReqDenom) : null;

  // Build bonus pool from preferred skills, skill tags, title & deliverables (excluding non-skill metadata tags)
  const reqCanonSet = new Set(concreteReqSkills.map(canonicalizeSkill));
  const bonusCandidates = [
    ...new Set(
      [
        ...prefSkills,
        ...opp.tags,
        ...extractTags(opp.title, structured.deliverables_or_tasks.join(" ")),
      ]
        .map((s) => s.trim())
        .filter((s) => {
          const canon = canonicalizeSkill(s);
          return isConcreteTechSkill(s) && !reqCanonSet.has(canon);
        }),
    ),
  ];

  const matchedPreferred: string[] = [];
  let prefCreditSum = 0;
  for (const cand of bonusCandidates) {
    const canon = canonicalizeSkill(cand);
    let c = scoreSkillMatch(cand, user.exactSkills, user.expandedSkills);
    if (
      c < 0.55 &&
      (opp.category === "research" || opp.category === "scholarships" || opp.category === "hackathons" || opp.category === "events") &&
      (user.domains.has(canon) || user.learningInterests.has(canon))
    ) {
      c = 0.75;
    }
    if (c >= 0.55) {
      matchedPreferred.push(cand);
      prefCreditSum += c;
    }
  }

  // Also check direct title keyword matches for user exact skills not in tags
  const titleTokens = new Set(tokenizeKeywords(opp.title));
  for (const skill of user.exactSkills) {
    if (skill.length >= 3 && titleTokens.has(skill) && !matchedRequired.includes(skill) && !matchedPreferred.includes(skill)) {
      matchedPreferred.push(skill);
      prefCreditSum += 0.85;
    }
  }

  const isGeneralSoftwareOrStemListing =
    /\b(software|computer science|it\b|information technology|open[- ]?source|stem|tech|developer|engineering|ai|data|startup|innovation|fellowship)\b/i.test(
      `${opp.title} ${structured.summary}`,
    );

  let ratio: number;
  if (concreteReqSkills.length > 0) {
    const reqScore = clamp01((requiredCoverage ?? 0) * 0.85 + Math.min(1, matchedRequired.length / 2) * 0.15);
    const prefDenom = Math.max(1, Math.min(2, bonusCandidates.length || 2));
    const prefScore = bonusCandidates.length > 0 ? clamp01(prefCreditSum / prefDenom) : reqScore;
    ratio = clamp01(Math.max(reqScore, reqScore * 0.8 + prefScore * 0.2));

    // Jobs & Internships multi-requirement confidence & title-specialty enforcement:
    // 1) A job matching 3+ concrete skills must always outrank a sparse 1-tag stub match ("1/1: ai" or "1/1: devops").
    // 2) If the job title explicitly names a concrete framework/language the user is missing (e.g. "Electron.js"), penalize hard.
    if (opp.category === "jobs" || opp.category === "internships") {
      const titleConcrete = extractConcreteSkills(opp.title).filter((s) => !isDomainSkill(s));
      const missingTitleTech = titleConcrete.filter(
        (t) => scoreSkillMatch(t, user.exactSkills, user.expandedSkills) < 0.55,
      );
      if (missingTitleTech.length > 0) {
        ratio = Math.min(0.52, ratio * 0.58);
      }

      const allMatched = [...new Set([...matchedRequired, ...matchedPreferred].map(canonicalizeSkill))];
      const concreteMatched = allMatched.filter((s) => !isDomainSkill(s));

      // DevOps / SRE role specialty check: don't score generic 1-tag "DevOps" jobs at 85% for non-DevOps devs
      if (
        /\b(devops|sre|site reliability|platform engineer)\b/i.test(opp.title) &&
        !user.exactSkills.has("devops")
      ) {
        const devopsTools = ["docker", "kubernetes", "terraform", "ci/cd", "linux", "aws", "azure", "gcp", "jenkins", "github actions"];
        const userDevopsCount = devopsTools.filter((t) => user.exactSkills.has(t)).length;
        if (userDevopsCount < 2) {
          ratio = Math.min(ratio, 0.42);
        }
      }

      if (allMatched.length === 1) {
        // Single-skill match cap: 1 broad domain tag ("ai", "machine learning", "devops") capped at 0.54;
        // 1 concrete tool ("javascript", "python") capped at 0.70 so 2-3+ skill matches always rank higher.
        ratio = Math.min(ratio, concreteMatched.length === 0 ? 0.54 : 0.7);
      } else if (allMatched.length === 2 && concreteMatched.length <= 1) {
        ratio = Math.min(ratio, 0.82);
      }
    }

    // Broad multi-track fellowships, academic scholarships & campus tech events where candidate is a strong coder
    if (
      ratio < 0.8 &&
      (userIsCoder || user.hasTechEducation) &&
      (opp.category === "scholarships" ||
        opp.category === "events" ||
        ((opp.category === "internships" || opp.category === "research") &&
          /\b(open[- ]?source|fellowship|software engineering|it\s*&?\s*software|student researcher|summer of code)\b/i.test(
            opp.title,
          )))
    ) {
      ratio = 0.84;
      if (matchedPreferred.length === 0) matchedPreferred.push(...[...user.exactSkills].slice(0, 2));
    }
  } else if (bonusCandidates.length > 0) {
    const poolDenom = Math.max(1, Math.min(2, bonusCandidates.length || 2));
    ratio = clamp01(prefCreditSum / poolDenom);
  } else {
    // Listings without specific programming tool requirements (e.g. academic scholarships, general IT internships, tech events)
    if (opp.category === "scholarships" || opp.category === "events") {
      ratio = userIsCoder || user.hasTechEducation || user.exactSkills.size > 0 ? 0.85 : 0.55;
    } else if (
      (opp.category === "internships" || opp.category === "research" || opp.category === "hackathons") &&
      isGeneralSoftwareOrStemListing &&
      (userIsCoder || user.hasTechEducation)
    ) {
      ratio = 0.84;
      if (matchedPreferred.length === 0) matchedPreferred.push(...[...user.exactSkills].slice(0, 2));
    } else {
      ratio = 0.35;
    }
  }

  let note: string | null = null;
  if (concreteReqSkills.length > 0 && matchedRequired.length > 0) {
    if (
      concreteReqSkills.length === 1 &&
      matchedRequired.length === 1 &&
      isDomainSkill(canonicalizeSkill(matchedRequired[0]!))
    ) {
      note = `Matches role domain: ${matchedRequired[0]}`;
    } else if (missingRequired.length > 0) {
      note = `Matches ${matchedRequired.length}/${concreteReqSkills.length} skills: ${matchedRequired.slice(0, 3).join(", ")} (missing ${missingRequired.slice(0, 2).join(", ")})`;
    } else {
      note = `Matches ${matchedRequired.length}/${concreteReqSkills.length} required skills: ${matchedRequired.slice(0, 3).join(", ")}`;
    }
  } else if (matchedPreferred.length > 0) {
    note = `Matches your skills: ${matchedPreferred.slice(0, 4).join(", ")}`;
  } else if (concreteReqSkills.length > 0) {
    note = `Missing required skills: ${missingRequired.slice(0, 3).join(", ")}`;
  }

  return {
    earned: round1(ratio * maxWeight),
    max: maxWeight,
    ratio: round1(ratio * 100) / 100,
    note,
    matchedRequired: matchedRequired.slice(0, 10),
    missingRequired: missingRequired.slice(0, 8),
    matchedPreferred: matchedPreferred.slice(0, 8),
    matchedGaps: [],
    requiredCoverage: requiredCoverage !== null ? round1(requiredCoverage * 100) / 100 : null,
  };
}
