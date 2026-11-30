import {
  buildFallbackStructuredDescription,
  parseStructuredDescription,
  type StructuredOpportunityDescription,
} from "@/lib/opportunity-schema";
import { extractTags } from "@/lib/skills";
import {
  BROAD_COURSE_UMBRELLA_SET,
  canonicalizeCountry,
  canonicalizeSkill,
  expandSkillSet,
  getSkillParents,
  inferSkillGapsFromProfile,
  isDomainSkill,
  tokenizeKeywords,
} from "./skills-graph";
import {
  EDUCATION_RANK,
  type EducationLevel,
  type MatchProfile,
  type MatchableOpportunity,
  type NormalizedUser,
  type SeniorityTier,
} from "./types";

/**
 * Recognizable international language names for multilingual candidate evaluation across global tech hubs.
 */
const KNOWN_LANGUAGE_NAMES = [
  "english",
  "urdu",
  "hindi",
  "bengali",
  "punjabi",
  "tamil",
  "telugu",
  "german",
  "french",
  "spanish",
  "portuguese",
  "arabic",
  "chinese",
  "mandarin",
  "cantonese",
  "japanese",
  "korean",
  "dutch",
  "italian",
  "turkish",
  "russian",
  "ukrainian",
  "polish",
  "romanian",
  "czech",
  "swedish",
  "norwegian",
  "danish",
  "finnish",
  "greek",
  "vietnamese",
  "indonesian",
  "malay",
  "tagalog",
  "filipino",
  "persian",
];

/**
 * Native and official language inferences by country.
 */
const COUNTRY_TO_NATIVE_LANGUAGES: Record<string, string[]> = {
  pakistan: ["urdu", "punjabi"],
  india: ["hindi"],
  bangladesh: ["bengali"],
  germany: ["german"],
  austria: ["german"],
  switzerland: ["german", "french", "italian"],
  france: ["french"],
  belgium: ["french", "dutch"],
  spain: ["spanish"],
  mexico: ["spanish"],
  argentina: ["spanish"],
  colombia: ["spanish"],
  chile: ["spanish"],
  brazil: ["portuguese"],
  portugal: ["portuguese"],
  italy: ["italian"],
  netherlands: ["dutch"],
  turkey: ["turkish"],
  china: ["chinese", "mandarin"],
  taiwan: ["chinese", "mandarin"],
  japan: ["japanese"],
  "south korea": ["korean"],
  korea: ["korean"],
  russia: ["russian"],
  ukraine: ["ukrainian", "russian"],
  poland: ["polish"],
  romania: ["romanian"],
  "czech republic": ["czech"],
  sweden: ["swedish"],
  norway: ["norwegian"],
  denmark: ["danish"],
  finland: ["finnish"],
  greece: ["greek"],
  vietnam: ["vietnamese"],
  indonesia: ["indonesian"],
  malaysia: ["malay"],
  philippines: ["filipino", "tagalog"],
  egypt: ["arabic"],
  "saudi arabia": ["arabic"],
  "united arab emirates": ["arabic"],
  qatar: ["arabic"],
  jordan: ["arabic"],
  kuwait: ["arabic"],
  iran: ["persian"],
};

/**
 * ---------------------------------------------------------------------------
 * COMPUTING & IT ACADEMIC DISCIPLINES
 * ---------------------------------------------------------------------------
 * This platform is specialized strictly for Computing, IT, Software Engineering,
 * AI, Cybersecurity, and Cloud opportunities (not for physics, biology, arts, or humanities).
 */
const IT_EDUCATION_PATTERNS: Array<[RegExp, string]> = [
  // 1. Computer Science (BSCS, MSCS, PhD CS, CS)
  [/\b(?:computer\s+science|bscs|mscs|phdcs|b\.?s\.?\s*(?:in\s+)?cs|m\.?s\.?\s*(?:in\s+)?cs)\b/i, "computer science"],

  // 2. Software Engineering (BSSE, MSSE, SE)
  [/\b(?:software\s+engineering|bsse|msse|b\.?s\.?\s*(?:in\s+)?se|m\.?s\.?\s*(?:in\s+)?se)\b/i, "software engineering"],

  // 3. Artificial Intelligence & Machine Learning (BSAI, MSAI, AI/ML)
  [/\b(?:artificial\s+intelligence|bsai|msai|machine\s+learning|deep\s+learning|data\s+intelligence)\b/i, "artificial intelligence"],

  // 4. Data Science & Big Data Analytics (BSDS, MSDS)
  [/\b(?:data\s+science|bsds|msds|data\s+analytics|big\s+data\s+analytics)\b/i, "data science"],

  // 5. Cybersecurity & Information Security (InfoSec, Cyber Defense)
  [/\b(?:cyber\s*security|information\s+security|infosec|network\s+security|bscys?|mscys?)\b/i, "cybersecurity"],

  // 6. Information Technology & Computer Information Systems (BSIT, MSIT, CIS, MIS)
  [/\b(?:information\s+technology|bsit|msit|computer\s+information\s+systems|cis\b|management\s+information\s+systems|mis\b)\b/i, "information technology"],

  // 7. Computer Systems & Computer Engineering (Embedded, Hardware-Software)
  [/\b(?:computer\s+engineering|computer\s+systems\s+engineering|embedded\s+systems)\b/i, "computer engineering"],

  // 8. Cloud Computing, DevOps & Systems Engineering
  [/\b(?:cloud\s+computing|computer\s+networking|telecommunication(?:\s+engineering)?|devops|systems\s+engineering)\b/i, "networking and cloud"],

  // 9. Human-Computer Interaction & Digital Informatics
  [/\b(?:human[\s-]computer\s+interaction|hci\b|interaction\s+design|digital\s+media\s+informatics)\b/i, "human computer interaction"],

  // 10. General Computing / Applied Computing
  [/\b(?:applied\s+computing|computational\s+sciences?|informatics)\b/i, "computing"],
];

/**
 * NON-IT / Non-Technical Fields:
 * Used to detect non-tech backgrounds (e.g. English Literature, Pure Physics, Biology, Arts, Medicine).
 */
const NON_IT_FIELD_PATTERNS: Array<[RegExp, string]> = [
  [/\b(?:english(?:\s+literature)?|linguistics|urdu\s+literature|history|philosophy|sociology|political\s+science|international\s+relations)\b/i, "humanities"],
  [/\b(?:physics|chemistry|biology|botany|zoology|geology|biochemistry)\b/i, "natural sciences"],
  [/\b(?:business\s+administration|bba\b|mba\b|finance|accounting|marketing|economics|commerce)\b/i, "business and commerce"],
  [/\b(?:medicine|mbbs\b|bds\b|pharmacy|nursing|dentistry)\b/i, "medical"],
  [/\b(?:law\b|llb\b|llm\b|civil\s+engineering|mechanical\s+engineering|chemical\s+engineering)\b/i, "other non-it"],
];

/**
 * ---------------------------------------------------------------------------
 * STEP 1: EDUCATION PARSER & LEVEL RESOLUTION
 * ---------------------------------------------------------------------------
 * Edge Cases Guarded:
 * 1. "be" collision: Never match bare English verb "be" (e.g., "Excited to be learning...").
 *    Only match Bachelor of Engineering with explicit context: "B.E. in Computer", "Bachelor of Engineering".
 * 2. "ms" collision: Never match "Ms. Name" or "100 ms latency". Only match Master of Science
 *    with academic context (e.g., "M.S. in CS", "MSCS", "Master's degree").
 * 3. Graduated vs Student: If candidate explicitly notes "Graduated in 2024" or "Completed BS",
 *    do NOT downgrade them to "undergraduate" even if profile.user_type is "student".
 */
function parseEducation(profile: MatchProfile): {
  level: EducationLevel;
  rank: number;
  fields: Set<string>;
  hasTechEducation: boolean;
  enrolledFromText: boolean;
} {
  const combined = [profile.education, profile.current_level, profile.headline, profile.ai_profile?.education]
    .filter(Boolean)
    .join(" · ");
  const low = combined.toLowerCase();

  // Extract identified computing & IT fields
  const fields = new Set<string>();
  for (const [re, field] of IT_EDUCATION_PATTERNS) {
    if (re.test(combined)) fields.add(field);
  }

  // Detect non-IT fields
  let nonItHits = 0;
  for (const [re] of NON_IT_FIELD_PATTERNS) {
    if (re.test(combined)) nonItHits++;
  }

  // Candidate has tech education if computing field is matched, or if they have tech skills and no pure non-tech degree
  const hasTechEducation = fields.size > 0 || (nonItHits === 0 && (profile.skills.length > 0 || !!profile.ai_profile?.skills?.length));

  // Explicit completion indicators
  const isExplicitlyGraduated = /\b(?:graduated|degree\s+awarded|completed|passout|alumni|alumnus|former\s+student)\b/i.test(low);

  // Active enrollment / studying indicators
  const enrolledFromText =
    !isExplicitlyGraduated &&
    /\b(?:student|undergrad|undergraduate|semester|freshman|sophomore|junior\s+year|senior\s+year|final\s+year|\d(?:st|nd|rd|th)\s+year|pursuing|enrolled|candidate|currently\s+studying)\b/i.test(
      low,
    );

  let level: EducationLevel = "unknown";

  // Tier 1: Doctoral / PhD
  if (/\b(?:ph\.?d|doctorate|doctoral)\b/i.test(low)) {
    level = /\b(?:candidate|student|pursuing|enrolled)\b/i.test(low) ? "masters" : "phd";
  }
  // Tier 2: Master's Degree (Safe regex: avoids "Ms." salutation or "50 ms" latency)
  else if (
    /\b(?:master'?s?(?:\s+degree)?|mscs\b|msse\b|msds\b|msai\b|msit\b|mphil\b|m\.?eng\b|graduate\s+student|postgrad(?:uate)?)\b/i.test(low) ||
    /\bm\.?s\.?\s+(?:in|of|degree|cs|se|it|ai|data|ds|software|computer|telecom)\b/i.test(low)
  ) {
    level = /\b(?:student|pursuing|candidate|enrolled|\d(?:st|nd)\s+year)\b/i.test(low) && !isExplicitlyGraduated
      ? "bachelors"
      : "masters";
  }
  // Tier 3: Currently enrolled undergraduate
  else if (enrolledFromText && (profile.user_type === "student" || /\b(?:bs|bsc|bachelor)\b/i.test(low))) {
    level = "undergraduate";
  }
  // Tier 4: Completed Bachelor's Degree (Safe regex: avoids English verb "be")
  else if (
    /\b(?:bachelor'?s?(?:\s+degree)?|bscs\b|bsse\b|bsai\b|bsds\b|bsit\b|bba\b|b\.?tech\b|b\.?eng\b)\b/i.test(low) ||
    /\bb\.?s\.?\s+(?:in|of|degree|cs|se|it|ai|data|ds|software|computer|engineering)\b/i.test(low) ||
    /\bb\.?e\.?\s+(?:in|of|degree|software|computer|electronic|telecom|electrical|it)\b/i.test(low)
  ) {
    level = isExplicitlyGraduated || profile.user_type === "professional" ? "bachelors" : "undergraduate";
  }
  // Tier 5: High School / Intermediate / College Entry
  else if (/\b(?:high\s*school|a[\s-]?levels?|o[\s-]?levels?|f\.?sc|ics\b|intermediate|matric(?:ulation)?)\b/i.test(low)) {
    level = "high_school";
  }
  // Tier 6: Default fallback for active student type
  else if (profile.user_type === "student") {
    level = "undergraduate";
  }

  return {
    level,
    rank: EDUCATION_RANK[level],
    fields,
    hasTechEducation,
    enrolledFromText,
  };
}

/**
 * ---------------------------------------------------------------------------
 * STEP 2: MONTH-AWARE DATE PARSER & INTERVAL EXTRACTION
 * ---------------------------------------------------------------------------
 * Edge Cases Guarded:
 * 1. Month-level precision: "Jan 2023 - Nov 2023" was previously returning 3 months
 *    because 2023 - 2023 = 0. Now returns exact 11 calendar months.
 * 2. Range index computation: Returns absolute month indices to support interval union.
 */
const MONTH_NAMES: Record<string, number> = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11,
};

type ParsedTimelineItem = {
  months: number;
  startMonthIdx: number | null; // (year - 2000) * 12 + month
  endMonthIdx: number | null;
};

function parsePeriodInterval(period?: string): ParsedTimelineItem {
  if (!period) return { months: 0, startMonthIdx: null, endMonthIdx: null };

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();
  const currentMonthIdx = (currentYear - 2000) * 12 + currentMonth;

  // Pattern: Optional Month + 4-digit Year (e.g. "Jan 2023", "October 2022", "2024")
  const dateRegex = /\b(?:([a-zA-Z]{3,9})\s+)?(19\d{2}|20\d{2})\b/g;
  const matches = [...period.matchAll(dateRegex)];

  if (matches.length >= 2) {
    const startMonthStr = (matches[0]![1] ?? "").toLowerCase().slice(0, 3);
    const startYear = Number(matches[0]![2]);
    const startM = startMonthStr in MONTH_NAMES ? MONTH_NAMES[startMonthStr]! : 0;

    const endMonthStr = (matches[1]![1] ?? "").toLowerCase().slice(0, 3);
    const endYear = Number(matches[1]![2]);
    const endM = endMonthStr in MONTH_NAMES ? MONTH_NAMES[endMonthStr]! : 11;

    const startIdx = (startYear - 2000) * 12 + startM;
    const endIdx = (endYear - 2000) * 12 + endM;

    if (endIdx >= startIdx && endYear - startYear <= 35) {
      const calculatedMonths = Math.max(1, endIdx - startIdx + 1);
      return { months: calculatedMonths, startMonthIdx: startIdx, endMonthIdx: endIdx };
    }
  }

  // Ongoing role: "Jan 2023 - Present"
  if (matches.length === 1 && /\b(?:present|current|now|ongoing)\b/i.test(period)) {
    const startMonthStr = (matches[0]![1] ?? "").toLowerCase().slice(0, 3);
    const startYear = Number(matches[0]![2]);
    const startM = startMonthStr in MONTH_NAMES ? MONTH_NAMES[startMonthStr]! : 0;
    const startIdx = (startYear - 2000) * 12 + startM;

    if (currentMonthIdx >= startIdx && currentYear - startYear <= 35) {
      const calculatedMonths = Math.max(1, currentMonthIdx - startIdx + 1);
      return { months: calculatedMonths, startMonthIdx: startIdx, endMonthIdx: currentMonthIdx };
    }
  }

  // Explicit duration annotations: "1.5 years", "8 months"
  const explicitYrs = period.match(/(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)/i);
  if (explicitYrs) {
    const mos = Math.round(Number(explicitYrs[1]) * 12);
    return { months: mos, startMonthIdx: null, endMonthIdx: null };
  }
  const explicitMos = period.match(/(\d+)\s*(?:months?|mos?)/i);
  if (explicitMos) {
    const mos = Number(explicitMos[1]);
    return { months: mos, startMonthIdx: null, endMonthIdx: null };
  }

  return { months: 0, startMonthIdx: null, endMonthIdx: null };
}

/**
 * ---------------------------------------------------------------------------
 * STEP 3: EXPERIENCE MERGER (INTERVAL UNION) & SENIORITY RESOLUTION
 * ---------------------------------------------------------------------------
 * Edge Cases Guarded:
 * 1. Concurrent Jobs: If a candidate has 2 overlapping jobs in the same calendar window,
 *    we merge the intervals so they don't count twice (preventing 2 yrs -> 4 yrs inflation).
 * 2. Internship Weighting: Internships count 0.4x toward full-time years (max 6 mos each).
 * 3. Student Guardrail: Unverified student tenure capped at realistic 1.5 yrs.
 */
function parseExperience(profile: MatchProfile): {
  years: number;
  internshipCount: number;
  seniority: SeniorityTier;
} {
  const levelText = [profile.current_level, profile.headline, profile.ai_profile?.current_level].filter(Boolean).join(" · ");

  // 1. Check for explicit numeric tenure in profile (e.g. from structured AI analysis)
  let explicitYears =
    typeof profile.ai_profile?.experience_years === "number" &&
    Number.isFinite(profile.ai_profile.experience_years) &&
    profile.ai_profile.experience_years >= 0 &&
    profile.ai_profile.experience_years <= 40
      ? profile.ai_profile.experience_years
      : -1;

  // Check explicit headline text: "3+ years of experience" (ignoring student year like "3rd year")
  const m = levelText.match(/(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)(?:\s+of)?(?:\s+exp)?/i);
  if (explicitYears < 0 && m && !/\b(?:1st|2nd|3rd|4th|\d+(?:st|nd|rd|th))\s+year\b/i.test(levelText)) {
    const val = Number(m[1]);
    if (Number.isFinite(val) && val >= 0 && val <= 40) explicitYears = val;
  }

  // 2. Timeline interval extraction
  const expItems = profile.experience?.length ? profile.experience : (profile.ai_profile?.experience ?? []);
  let internshipCount = 0;
  let unanchoredFullTimeMonths = 0;
  let internshipMonthsEquivalent = 0;

  // Collect bounded timeline intervals for full-time roles: [startIdx, endIdx]
  const fullTimeIntervals: Array<[number, number]> = [];

  for (const item of expItems) {
    const titleLow = `${item.title ?? ""} ${item.summary ?? ""}`.toLowerCase();
    const isIntern = /\b(?:intern|internship|trainee|apprentice|fellow|volunteer|ambassador|society|club|student)\b/i.test(titleLow);
    const parsed = parsePeriodInterval(item.period);

    if (isIntern) {
      internshipCount++;
      // Internships are credited at 0.4x with max 6 months equivalent
      internshipMonthsEquivalent += Math.min(parsed.months || 3, 6) * 0.4;
    } else {
      if (parsed.startMonthIdx !== null && parsed.endMonthIdx !== null) {
        fullTimeIntervals.push([parsed.startMonthIdx, parsed.endMonthIdx]);
      } else {
        unanchoredFullTimeMonths += parsed.months || 10;
      }
    }
  }

  // 3. Interval Union: Merge overlapping calendar spans to prevent inflation
  fullTimeIntervals.sort((a, b) => a[0] - b[0]);
  let mergedCalendarMonths = 0;
  if (fullTimeIntervals.length > 0) {
    let curStart = fullTimeIntervals[0]![0];
    let curEnd = fullTimeIntervals[0]![1];

    for (let i = 1; i < fullTimeIntervals.length; i++) {
      const [nextStart, nextEnd] = fullTimeIntervals[i]!;
      if (nextStart <= curEnd) {
        curEnd = Math.max(curEnd, nextEnd); // Overlapping role: extend current window
      } else {
        mergedCalendarMonths += Math.max(1, curEnd - curStart + 1);
        curStart = nextStart;
        curEnd = nextEnd;
      }
    }
    mergedCalendarMonths += Math.max(1, curEnd - curStart + 1);
  }

  const totalCalculatedMonths = mergedCalendarMonths + unanchoredFullTimeMonths + internshipMonthsEquivalent;
  const fromItems = Math.round((totalCalculatedMonths / 12) * 10) / 10;

  let years = explicitYears >= 0 ? Math.max(explicitYears, fromItems) : fromItems;

  // Student sanity guardrail: prevent students from being calculated as 5+ years seniority
  if (profile.user_type === "student" && explicitYears < 0) {
    years = Math.min(years, 1.5);
  }
  years = Math.max(0, Math.min(30, Math.round(years * 10) / 10));

  // 4. Seniority Tier Mapping
  let seniority: SeniorityTier;
  if (/\b(?:lead|principal|staff|head\s+of|director|vp\b|architect|cto)\b/i.test(levelText) || years >= 7) {
    seniority = "lead";
  } else if (/\b(?:senior|sr\.?)\b/i.test(levelText) || years >= 4.5) {
    seniority = "senior";
  } else if (/\b(?:mid[\s-]?level|intermediate|software\s+engineer\s+ii|sde\s+ii)\b/i.test(levelText) || years >= 2) {
    seniority = "mid";
  } else if (profile.user_type === "student") {
    seniority = internshipCount > 0 || years >= 0.5 ? "intern" : "beginner";
  } else {
    seniority = years >= 0.5 ? "entry" : "beginner";
  }

  return { years, internshipCount, seniority };
}

/**
 * ---------------------------------------------------------------------------
 * STEP 4: LANGUAGE PARSING & COUNTRY INFERENCE
 * ---------------------------------------------------------------------------
 */
function parseLanguages(profile: MatchProfile, country: string | null): Set<string> {
  const langs = new Set<string>(["english"]);

  // Automatically credit inferred native/official languages based on user's country
  if (country && country in COUNTRY_TO_NATIVE_LANGUAGES) {
    for (const l of COUNTRY_TO_NATIVE_LANGUAGES[country]!) {
      langs.add(l);
    }
  }

  const blob = [
    ...profile.skills,
    ...profile.interests,
    profile.headline,
    profile.education,
    profile.resume_summary,
    profile.ai_profile?.summary,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  for (const lang of KNOWN_LANGUAGE_NAMES) {
    if (new RegExp(`\\b${lang}\\b`, "i").test(blob)) langs.add(lang);
  }
  return langs;
}

/**
 * ---------------------------------------------------------------------------
 * LAYER 0 ENTRY POINT: normalizeUser
 * ---------------------------------------------------------------------------
 * Pre-computes a clean, typed, canonical user representation ONCE before
 * evaluating opportunities.
 */
export function normalizeUser(profile: MatchProfile): NormalizedUser {
  const edu = parseEducation(profile);
  const exp = parseExperience(profile);
  const isCurrentlyEnrolled = profile.user_type === "student" || edu.enrolledFromText;

  // 1. Location & Country Normalization
  const locationParts = [profile.location, profile.country]
    .filter(Boolean)
    .flatMap((p) => p!.split(/[,/|]/))
    .map((p) => p.trim().toLowerCase())
    .filter((p) => p.length > 1);

  const rawCountry = profile.country?.trim() || (locationParts.length > 1 ? locationParts[locationParts.length - 1] : null);
  const country = canonicalizeCountry(rawCountry) || null;
  const city =
    locationParts.find((part) => {
      const c = canonicalizeCountry(part);
      return c !== country && part.length > 2;
    }) ?? null;

  const placeTokens = [...new Set([...locationParts, ...(country ? [country] : [])])];
  const knownLanguages = parseLanguages(profile, country);

  // 2. Skills Graph Expansion (exact skills, expanded parent skills, and derived technical domains)
  const rawSkills = [...profile.skills, ...(profile.ai_profile?.skills ?? [])];
  const { exact: exactSkills, expanded: expandedSkills, derivedDomains } = expandSkillSet(rawSkills);

  const domains = new Set<string>(derivedDomains);
  const learningInterests = new Set<string>();
  const isSpecificLearningTopic = (c: string) =>
    Boolean(c) && !exactSkills.has(c) && !expandedSkills.has(c) && !BROAD_COURSE_UMBRELLA_SET.has(c);

  for (const interest of [...profile.interests, ...(profile.ai_profile?.interests ?? [])]) {
    const canon = canonicalizeSkill(interest);
    if (canon) {
      domains.add(canon);
      if (isSpecificLearningTopic(canon)) learningInterests.add(canon);
    }
    for (const tag of extractTags(interest)) {
      const tagCanon = canonicalizeSkill(tag);
      if (!tagCanon) continue;
      domains.add(tagCanon);
      if (isSpecificLearningTopic(tagCanon)) learningInterests.add(tagCanon);
    }
  }
  const goalSignals = new Set<string>();
  for (const tag of extractTags(profile.goals, profile.ai_profile?.goal)) {
    const tagCanon = canonicalizeSkill(tag);
    if (!tagCanon) continue;
    domains.add(tagCanon);
    if (!BROAD_COURSE_UMBRELLA_SET.has(tagCanon)) {
      goalSignals.add(tagCanon);
    }
    if (isSpecificLearningTopic(tagCanon)) {
      learningInterests.add(tagCanon);
    }
  }
  for (const tag of extractTags(profile.headline)) {
    const tagCanon = canonicalizeSkill(tag);
    if (tagCanon) domains.add(tagCanon);
  }

  // 3. Goal & Career Keyword Tokens
  const expText = (profile.experience ?? []).map((e) => `${e.title} ${e.summary ?? ""}`).join(" ");
  const goalTokens = new Set<string>(
    tokenizeKeywords(
      [profile.goals, profile.ai_profile?.goal, profile.headline, profile.current_level, expText, profile.resume_summary]
        .filter(Boolean)
        .join(" "),
    ),
  );

  // 4. Exact Skill Gaps & Derived Parent Gap Domains for Course Recommendations
  // Filters out exact skills, implied non-domain parent skills, and broad umbrella words ("backend", "engineering")
  // so courses only match on concrete learnable skills and disciplines.
  const isAlreadyKnown = (canon: string) =>
    exactSkills.has(canon) ||
    (!isDomainSkill(canon) && expandedSkills.has(canon)) ||
    BROAD_COURSE_UMBRELLA_SET.has(canon);

  const gapSkills = new Set<string>();
  const gapDomains = new Set<string>();
  const hasExplicitGaps = Array.isArray(profile.ai_profile?.gaps);
  const rawGaps = hasExplicitGaps
    ? profile.ai_profile!.gaps!
    : inferSkillGapsFromProfile({ exactSkills, expandedSkills, domains, learningInterests, goalSignals });
  for (const g of rawGaps) {
    const canonDirect = canonicalizeSkill(g);
    if (canonDirect && canonDirect.length <= 40 && !isAlreadyKnown(canonDirect)) {
      gapSkills.add(canonDirect);
    }
    const directParents = canonDirect ? getSkillParents(canonDirect) : [];
    if (directParents.length > 0) {
      for (const parent of directParents) {
        if (parent && !isAlreadyKnown(parent)) gapDomains.add(parent);
      }
    } else {
      const isEngDesign = /\b(?:system|database|api|software|schema|network|architecture|algorithm)\s+design\b/i.test(g);
      for (const tag of extractTags(g)) {
        const tagCanon = canonicalizeSkill(tag);
        if (!tagCanon || isAlreadyKnown(tagCanon)) continue;
        if (isEngDesign && tagCanon === "design") continue;
        gapDomains.add(tagCanon);
      }
    }
  }
  for (const gap of gapSkills) {
    gapDomains.delete(gap);
  }

  return {
    userType: profile.user_type,
    isCurrentlyEnrolled,
    experienceYears: exp.years,
    internshipCount: exp.internshipCount,
    seniority: exp.seniority,
    educationLevel: edu.level,
    educationRank: edu.rank,
    educationFields: edu.fields,
    hasTechEducation: edu.hasTechEducation,
    country,
    city,
    placeTokens,
    openToRemote: profile.open_to_remote,
    knownLanguages,
    exactSkills,
    expandedSkills,
    domains,
    goalTokens,
    gapSkills,
    gapDomains,
    learningInterests,
    preferredCategories: new Set(profile.preferred_categories),
  };
}

/**
 * Parses the opportunity's structured JSON description (fast JSON.parse) with seamless fallback
 * if any legacy plain-text record is ever encountered.
 */
export function getStructuredOpportunity(opp: MatchableOpportunity): StructuredOpportunityDescription {
  const parsed = parseStructuredDescription(opp.description);
  if (parsed) return parsed;
  return buildFallbackStructuredDescription({
    category: opp.category,
    title: opp.title,
    organization: opp.organization ?? null,
    description: opp.description ?? null,
    location: opp.location,
    is_remote: opp.is_remote,
    is_free: opp.is_free ?? true,
    reward: opp.reward ?? null,
    tags: opp.tags ?? [],
  });
}
