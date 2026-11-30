import { z } from "zod";
import {
  educationFrom,
  experienceFrom,
  htmlToText,
  isGermanText,
  languagesFrom,
  perksFrom,
  proseDetails,
  readFacts,
  requirementBullets,
  salaryFrom,
  workAuthFrom,
  type OpportunityDetails,
} from "./details";
import { extractConcreteSkills } from "./engine/skills-graph";
import { extractTags } from "./skills";
import type { Category } from "./types";

// ---------------------------------------------------------------------------
// Fixed, strict, rule-ready JSON schema stored in `opportunities.description`.
// Every newly scraped opportunity is enriched once (via Gemini, with a strict
// schema-identical fallback if Gemini is unavailable) and NEVER overwritten on
// subsequent syncs while the listing remains live on its source portal.
// ---------------------------------------------------------------------------

export const STRUCTURED_DESCRIPTION_VERSION = 1 as const;

export const AUDIENCE_VALUES = ["student", "graduate", "professional", "all"] as const;
export const EXPERIENCE_LEVEL_VALUES = ["beginner", "entry", "intern", "mid", "senior", "lead", "any"] as const;
export const EMPLOYMENT_TYPE_VALUES = [
  "full_time",
  "part_time",
  "internship",
  "contract",
  "freelance",
  "program",
  "event",
  "course",
  "competition",
  "unknown",
] as const;
export const WORK_MODE_VALUES = ["remote", "hybrid", "onsite", "online", "unknown"] as const;
export const EDUCATION_LEVEL_VALUES = [
  "none",
  "high_school",
  "undergraduate",
  "bachelors",
  "masters",
  "phd",
  "any",
  "unknown",
] as const;
export const LANGUAGE_LEVEL_VALUES = ["basic", "intermediate", "fluent", "native", "unspecified"] as const;
export const TRI_STATE_VALUES = ["yes", "no", "unknown"] as const;
export const FUNDING_TYPE_VALUES = [
  "salary",
  "stipend",
  "fully_funded",
  "partial_funding",
  "prize",
  "unpaid",
  "free_learning",
  "unknown",
] as const;

export const LanguageRequirementZ = z.object({
  language: z.string().trim().min(1).max(40),
  level: z.enum(LANGUAGE_LEVEL_VALUES).catch("unspecified"),
  required: z.boolean().catch(true),
});

export const StructuredOpportunityPayloadZ = z.object({
  summary: z.string().trim().max(500).catch(""),
  highlights: z.array(z.string().trim().min(1).max(140)).max(6).catch([]),
  classification: z.object({
    audience: z.enum(AUDIENCE_VALUES).catch("all"),
    experience_level: z.enum(EXPERIENCE_LEVEL_VALUES).catch("any"),
    employment_type: z.enum(EMPLOYMENT_TYPE_VALUES).catch("unknown"),
    work_mode: z.enum(WORK_MODE_VALUES).catch("unknown"),
    domains: z.array(z.string().trim().min(1).max(40)).max(10).catch([]),
  }),
  requirements: z.object({
    required_skills: z.array(z.string().trim().min(1).max(50)).max(25).catch([]),
    preferred_skills: z.array(z.string().trim().min(1).max(50)).max(20).catch([]),
    min_experience_years: z.number().min(0).max(30).nullable().catch(null),
    max_experience_years: z.number().min(0).max(30).nullable().catch(null),
    education_level: z.enum(EDUCATION_LEVEL_VALUES).catch("unknown"),
    education_fields: z.array(z.string().trim().min(1).max(80)).max(8).catch([]),
    enrollment_required: z.boolean().nullable().catch(null),
    languages: z.array(LanguageRequirementZ).max(8).catch([]),
    other_requirements: z.array(z.string().trim().min(1).max(200)).max(10).catch([]),
  }),
  eligibility: z.object({
    eligible_countries: z.array(z.string().trim().min(1).max(60)).max(20).catch([]),
    excluded_countries: z.array(z.string().trim().min(1).max(60)).max(20).catch([]),
    must_reside_in: z.array(z.string().trim().min(1).max(60)).max(10).catch([]),
    work_authorization_required: z.string().trim().max(120).nullable().catch(null),
    visa_sponsorship: z.enum(TRI_STATE_VALUES).catch("unknown"),
    open_to_pakistan: z.enum(TRI_STATE_VALUES).catch("unknown"),
    min_age: z.number().int().min(10).max(99).nullable().catch(null),
    max_age: z.number().int().min(10).max(99).nullable().catch(null),
    min_gpa: z.string().trim().max(30).nullable().catch(null),
    team_size: z.string().trim().max(40).nullable().catch(null),
    rules: z.array(z.string().trim().min(1).max(200)).max(10).catch([]),
  }),
  compensation: z.object({
    is_paid: z.boolean().nullable().catch(null),
    is_free_to_apply: z.boolean().catch(true),
    funding_type: z.enum(FUNDING_TYPE_VALUES).catch("unknown"),
    amount_text: z.string().trim().max(120).nullable().catch(null),
    perks: z.array(z.string().trim().min(1).max(80)).max(10).catch([]),
  }),
  deliverables_or_tasks: z.array(z.string().trim().min(1).max(200)).max(10).catch([]),
});

export const StructuredOpportunityDescriptionZ = StructuredOpportunityPayloadZ.extend({
  schema_version: z.literal(STRUCTURED_DESCRIPTION_VERSION),
  enrichment_source: z.enum(["gemini", "rule_fallback"]),
  enriched_at: z.string(),
});

export type StructuredOpportunityPayload = z.infer<typeof StructuredOpportunityPayloadZ>;
export type StructuredOpportunityDescription = z.infer<typeof StructuredOpportunityDescriptionZ>;

// JSON Schema passed directly to Gemini's `responseJsonSchema` for strict fixed-syntax output.
const str = { type: "string" };
const nullableStr = { type: ["string", "null"] };
const nullableNum = { type: ["number", "null"] };
const nullableInt = { type: ["integer", "null"] };
const nullableBool = { type: ["boolean", "null"] };
const strArr = { type: "array", items: str };

export const OPPORTUNITY_JSON_SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string", description: "1-2 concise sentences explaining what this opportunity is." },
    highlights: {
      ...strArr,
      description: "2-4 short factual highlights (each under 95 chars) summarizing role/program, eligibility, skills, and funding/reward.",
    },
    classification: {
      type: "object",
      properties: {
        audience: { type: "string", enum: [...AUDIENCE_VALUES] },
        experience_level: { type: "string", enum: [...EXPERIENCE_LEVEL_VALUES] },
        employment_type: { type: "string", enum: [...EMPLOYMENT_TYPE_VALUES] },
        work_mode: { type: "string", enum: [...WORK_MODE_VALUES] },
        domains: { ...strArr, description: "Lowercase tech domains like ai, backend, frontend, cloud, security, data science, algorithms." },
      },
      required: ["audience", "experience_level", "employment_type", "work_mode", "domains"],
    },
    requirements: {
      type: "object",
      properties: {
        required_skills: { ...strArr, description: "Lowercase concrete skills/technologies strictly required." },
        preferred_skills: { ...strArr, description: "Lowercase nice-to-have / bonus skills." },
        min_experience_years: nullableNum,
        max_experience_years: nullableNum,
        education_level: { type: "string", enum: [...EDUCATION_LEVEL_VALUES] },
        education_fields: { ...strArr, description: "Lowercase fields of study if mentioned (e.g. computer science)." },
        enrollment_required: { ...nullableBool, description: "true only if applicant must be currently enrolled as a student, false if explicitly not, else null." },
        languages: {
          type: "array",
          items: {
            type: "object",
            properties: {
              language: { type: "string", description: "Lowercase language name, e.g. english, german." },
              level: { type: "string", enum: [...LANGUAGE_LEVEL_VALUES] },
              required: { type: "boolean" },
            },
            required: ["language", "level", "required"],
          },
        },
        other_requirements: { ...strArr, description: "Concrete non-skill requirements (portfolio, publications, laptop, GitHub, etc.)." },
      },
      required: [
        "required_skills",
        "preferred_skills",
        "min_experience_years",
        "max_experience_years",
        "education_level",
        "education_fields",
        "enrollment_required",
        "languages",
        "other_requirements",
      ],
    },
    eligibility: {
      type: "object",
      properties: {
        eligible_countries: { ...strArr, description: "Lowercase country names or ['worldwide'] if open globally. Empty array if unspecified." },
        excluded_countries: { ...strArr, description: "Lowercase excluded countries if stated." },
        must_reside_in: { ...strArr, description: "Lowercase countries/cities applicant must reside in if strictly required." },
        work_authorization_required: { ...nullableStr, description: "Explicit work permit / authorization requirement if stated, else null." },
        visa_sponsorship: { type: "string", enum: [...TRI_STATE_VALUES] },
        open_to_pakistan: {
          type: "string",
          enum: [...TRI_STATE_VALUES],
          description: "'yes' if open worldwide, online/open-to-all, or explicitly includes Pakistan; 'no' if restricted exclusively to US/EU/UK/India/etc. without visa sponsorship; otherwise 'unknown'.",
        },
        min_age: nullableInt,
        max_age: nullableInt,
        min_gpa: nullableStr,
        team_size: nullableStr,
        rules: { ...strArr, description: "Explicit short eligibility rules stated in the listing." },
      },
      required: [
        "eligible_countries",
        "excluded_countries",
        "must_reside_in",
        "work_authorization_required",
        "visa_sponsorship",
        "open_to_pakistan",
        "min_age",
        "max_age",
        "min_gpa",
        "team_size",
        "rules",
      ],
    },
    compensation: {
      type: "object",
      properties: {
        is_paid: nullableBool,
        is_free_to_apply: { type: "boolean" },
        funding_type: { type: "string", enum: [...FUNDING_TYPE_VALUES] },
        amount_text: nullableStr,
        perks: { ...strArr, description: "Short perks like visa sponsorship, relocation, stipend, certificate, swag." },
      },
      required: ["is_paid", "is_free_to_apply", "funding_type", "amount_text", "perks"],
    },
    deliverables_or_tasks: {
      ...strArr,
      description: "Up to 5 short bullets describing core responsibilities, curriculum topics, or what participants build.",
    },
  },
  required: ["summary", "highlights", "classification", "requirements", "eligibility", "compensation", "deliverables_or_tasks"],
};

/** Multi-item batch schema: sends N opportunities in ONE Gemini API call to preserve free-tier RPM/RPD quota. */
export const OPPORTUNITY_BATCH_JSON_SCHEMA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      description: "One structured extraction object for every input opportunity, preserving each input item_id exactly.",
      items: {
        type: "object",
        properties: {
          item_id: { type: "string", description: "Exact item_id from the corresponding input opportunity." },
          ...OPPORTUNITY_JSON_SCHEMA.properties,
        },
        required: ["item_id", ...OPPORTUNITY_JSON_SCHEMA.required],
      },
    },
  },
  required: ["items"],
};

// ---------------------------------------------------------------------------
// Parsing, validation, normalization & serialization helpers
// ---------------------------------------------------------------------------

const dedupeLower = (arr: string[], limit: number): string[] => {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of arr) {
    const clean = raw.replace(/\s+/g, " ").trim().toLowerCase();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= limit) break;
  }
  return out;
};

const dedupeStrings = (arr: string[], limit: number, maxLen = 180): string[] => {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of arr) {
    const clean = raw.replace(/\s+/g, " ").trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean.length > maxLen ? `${clean.slice(0, maxLen - 1).trimEnd()}…` : clean);
    if (out.length >= limit) break;
  }
  return out;
};

export function normalizeStructuredPayload(
  raw: unknown,
  enrichmentSource: "gemini" | "rule_fallback",
  enrichedAt = new Date().toISOString(),
): StructuredOpportunityDescription | null {
  const parsed = StructuredOpportunityPayloadZ.safeParse(raw);
  if (!parsed.success) return null;
  const d = parsed.data;
  return {
    schema_version: STRUCTURED_DESCRIPTION_VERSION,
    enrichment_source: enrichmentSource,
    enriched_at: enrichedAt,
    summary: d.summary.replace(/\s+/g, " ").trim(),
    highlights: dedupeStrings(d.highlights, 4, 110),
    classification: {
      audience: d.classification.audience,
      experience_level: d.classification.experience_level,
      employment_type: d.classification.employment_type,
      work_mode: d.classification.work_mode,
      domains: dedupeLower(d.classification.domains, 10),
    },
    requirements: {
      required_skills: dedupeLower(d.requirements.required_skills, 25),
      preferred_skills: dedupeLower(d.requirements.preferred_skills, 20),
      min_experience_years: d.requirements.min_experience_years,
      max_experience_years: d.requirements.max_experience_years,
      education_level: d.requirements.education_level,
      education_fields: dedupeLower(d.requirements.education_fields, 8),
      enrollment_required: d.requirements.enrollment_required,
      languages: d.requirements.languages.map((l) => ({
        language: l.language.toLowerCase(),
        level: l.level,
        required: l.required,
      })),
      other_requirements: dedupeStrings(d.requirements.other_requirements, 8, 180),
    },
    eligibility: {
      eligible_countries: dedupeLower(d.eligibility.eligible_countries, 20),
      excluded_countries: dedupeLower(d.eligibility.excluded_countries, 20),
      must_reside_in: dedupeLower(d.eligibility.must_reside_in, 10),
      work_authorization_required: d.eligibility.work_authorization_required || null,
      visa_sponsorship: d.eligibility.visa_sponsorship,
      open_to_pakistan: d.eligibility.open_to_pakistan,
      min_age: d.eligibility.min_age,
      max_age: d.eligibility.max_age,
      min_gpa: d.eligibility.min_gpa || null,
      team_size: d.eligibility.team_size || null,
      rules: dedupeStrings(d.eligibility.rules, 8, 180),
    },
    compensation: {
      is_paid: d.compensation.is_paid,
      is_free_to_apply: d.compensation.is_free_to_apply,
      funding_type: d.compensation.funding_type,
      amount_text: d.compensation.amount_text || null,
      perks: dedupeStrings(d.compensation.perks, 8, 80),
    },
    deliverables_or_tasks: dedupeStrings(d.deliverables_or_tasks, 6, 180),
  };
}

/** Parses `opportunities.description` if it contains our structured JSON envelope, else null. */
export function parseStructuredDescription(description: string | null | undefined): StructuredOpportunityDescription | null {
  if (!description) return null;
  const trimmed = description.trim();
  if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) return null;
  try {
    const json = JSON.parse(trimmed);
    const res = StructuredOpportunityDescriptionZ.safeParse(json);
    return res.success ? res.data : null;
  } catch {
    return null;
  }
}

export function isStructuredDescription(description: string | null | undefined): boolean {
  return parseStructuredDescription(description) !== null;
}

export function serializeStructuredDescription(data: StructuredOpportunityDescription): string {
  return JSON.stringify(data);
}

/** Clean readable representation for search snippets or plain-text consumers. */
export function structuredToReadableText(d: StructuredOpportunityDescription): string {
  const parts: string[] = [];
  if (d.summary) parts.push(d.summary);
  if (d.eligibility.rules.length) {
    parts.push(`Eligibility:\n${d.eligibility.rules.map((r) => `- ${r}`).join("\n")}`);
  }
  if (d.requirements.required_skills.length) {
    parts.push(`Required skills: ${d.requirements.required_skills.join(", ")}`);
  }
  if (d.requirements.preferred_skills.length) {
    parts.push(`Preferred skills: ${d.requirements.preferred_skills.join(", ")}`);
  }
  if (d.requirements.other_requirements.length) {
    parts.push(`Requirements:\n${d.requirements.other_requirements.map((r) => `- ${r}`).join("\n")}`);
  }
  if (d.deliverables_or_tasks.length) {
    parts.push(`What you'll do:\n${d.deliverables_or_tasks.map((t) => `- ${t}`).join("\n")}`);
  }
  return parts.join("\n\n").trim();
}

// ---------------------------------------------------------------------------
// Deterministic fallback (produces 100% identical fixed JSON schema if Gemini
// is unconfigured or temporarily fails on an item).
// ---------------------------------------------------------------------------

export type EnrichableInput = {
  source?: string;
  category: Category;
  title: string;
  organization: string | null;
  description: string | null;
  location: string | null;
  is_remote: boolean;
  is_free: boolean;
  cost_kind?: "free_programme" | "free_to_apply" | "paid" | "unknown";
  open_to_pakistan?: "yes" | "no" | "unknown";
  reward: string | null;
  tags: string[];
  details?: OpportunityDetails;
};

function parseExpYears(expText: string | undefined): { min: number | null; max: number | null } {
  if (!expText) return { min: null, max: null };
  const m = expText.match(/(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?/);
  if (!m) return { min: null, max: null };
  return { min: Number(m[1]), max: m[2] ? Number(m[2]) : null };
}

function inferEducationLevel(
  text: string,
  category?: Category,
): StructuredOpportunityDescription["requirements"]["education_level"] {
  if (/\bno (formal )?degree required|degree not required\b/i.test(text)) return "none";
  // Strip prerequisite degree phrases ("holding an undergraduate/bachelor's degree") before finding the target level
  const cleaned = text.replace(
    /\b(?:requir(?:es?|ing)|hold(?:ing)?|completed|earning|with)\s+(?:a\s+|an\s+)?(?:completed\s+)?(?:undergraduate|bachelor'?s?|first)\s+degree\b/gi,
    " ",
  );
  if (/\bhigh school\b/i.test(cleaned)) return "high_school";
  if (/\bundergraduates?\b|currently enrolled|university student|werkstudent|working student/i.test(cleaned)) return "undergraduate";
  if (/\bbachelor'?s?|b\.?sc|college degree|university degree\b/i.test(cleaned)) return "bachelors";
  if (/\bmaster'?s\b|\bmaster of\b|\bm\.?sc\b|\bm\.?s\.?\s+degree\b|\bpostgraduate\b|\bgraduate degree\b/i.test(cleaned)) {
    // A scholarship to *study* a Master's degree requires holding a Bachelor's degree (or final-year undergrad) to apply.
    return category === "scholarships" ? "bachelors" : "masters";
  }
  if (/\bph\.?d|doctoral|doctorate\b/i.test(cleaned)) {
    // A scholarship to *study* a PhD requires holding a Master's degree to apply.
    return category === "scholarships" ? "masters" : "phd";
  }
  return "unknown";
}

function inferExperienceLevel(
  category: Category,
  title: string,
  minYears: number | null,
): StructuredOpportunityDescription["classification"]["experience_level"] {
  if (category === "internships" || /\bintern(ship)?|werkstudent|working student\b/i.test(title)) return "intern";
  if (/\b(head of|director|principal|staff|vp|lead|architect)\b/i.test(title)) return "lead";
  if (/\b(senior|sr\.?)\b/i.test(title) || (minYears !== null && minYears >= 5)) return "senior";
  if (/\b(mid[- ]?level|experienced)\b/i.test(title) || (minYears !== null && minYears >= 2)) return "mid";
  if (/\b(junior|jr\.?|entry[- ]?level|graduate|associate|trainee)\b/i.test(title)) return "entry";
  if (/\bbeginner|introduct|from scratch|fundamentals\b/i.test(title)) return "beginner";
  return "any";
}

function inferEmploymentType(
  category: Category,
  title: string,
  employment?: string,
): StructuredOpportunityDescription["classification"]["employment_type"] {
  const hay = `${employment ?? ""} ${title}`.toLowerCase();
  if (category === "courses") return "course";
  if (category === "events") return "event";
  if (category === "competitions" || category === "hackathons") return "competition";
  if (category === "scholarships" || category === "research") return "program";
  if (category === "internships" || /\bintern|werkstudent|working student|trainee\b/.test(hay)) return "internship";
  if (/\bpart[- ]?time\b/.test(hay)) return "part_time";
  if (/\bfreelance\b/.test(hay)) return "freelance";
  if (/\bcontract\b/.test(hay)) return "contract";
  if (/\bfull[- ]?time\b/.test(hay) || category === "jobs") return "full_time";
  return "unknown";
}

export function buildFallbackStructuredDescription(input: EnrichableInput): StructuredOpportunityDescription {
  const existingJson = parseStructuredDescription(input.description);
  const { points: existingPoints, body } = existingJson
    ? {
        points: existingJson.highlights,
        body: [existingJson.summary, ...existingJson.deliverables_or_tasks, ...existingJson.requirements.other_requirements].join("\n"),
      }
    : readFacts(input.description);
  const plainText = htmlToText(body || (existingJson ? existingJson.summary : input.description) || "", 6000);
  const fullText = `${input.title}\n${plainText}`;
  const det = input.details;
  const prose = proseDetails(fullText);

  const expStr = det?.experience ?? experienceFrom(fullText);
  const { min: minYears, max: maxYears } = parseExpYears(expStr);
  const eduText = det?.education ?? det?.level ?? prose.level ?? educationFrom(fullText) ?? "";
  const eduLevel = inferEducationLevel(eduText, input.category);
  const enrollmentRequired = /\b(currently enrolled|enrolled (?:as an? |in an? |at )?(?:accredited |an? )?(?:student|university|universities|college|undergraduate)|werkstudent|working student)\b/i.test(fullText)
    ? true
    : null;

  const concreteSkills = extractConcreteSkills(input.title, plainText, (input.tags ?? []).join(" "));
  const extractedSkills = extractTags(input.title, plainText, (input.tags ?? []).join(" "));
  const requiredSkills = dedupeLower(
    [...(det?.skills ?? []), ...(concreteSkills.length > 0 ? concreteSkills : extractedSkills)],
    20,
  );

  const rawLangs = det?.languages ?? languagesFrom(fullText);
  const languages: StructuredOpportunityDescription["requirements"]["languages"] = rawLangs.map((l) => {
    const name = l.split("(")[0]!.trim().toLowerCase();
    const level: StructuredOpportunityDescription["requirements"]["languages"][number]["level"] =
      /\b(C1|C2|fluent|native|business)\b/i.test(l)
        ? "fluent"
        : /\b(B1|B2|intermediate)\b/i.test(l)
          ? "intermediate"
          : /\b(A1|A2|basic)\b/i.test(l)
            ? "basic"
            : "unspecified";
    return { language: name, level, required: true };
  });
  if (!languages.some((l) => l.language === "german") && isGermanText(plainText)) {
    languages.push({ language: "german", level: "fluent", required: true });
  }

  const workAuth = det?.workAuth ?? workAuthFrom(fullText) ?? null;
  const perks = det?.perks ?? perksFrom(fullText);
  const visaSponsorship: "yes" | "no" | "unknown" = /no visa sponsorship/i.test(workAuth ?? "")
    ? "no"
    : perks.some((p) => /visa sponsorship/i.test(p))
      ? "yes"
      : "unknown";

  const locLow = (input.location ?? "").toLowerCase();
  const isGlobal =
    input.is_remote && !workAuth && (!locLow || /worldwide|anywhere|global|online|remote/.test(locLow));
  const mentionsPakistan = /\bpakistan|lahore|karachi|islamabad|rawalpindi|peshawar|faisalabad|multan|nust|fast|lums|giki|uet\b/i.test(
    `${input.location ?? ""} ${fullText}`,
  );
  const restrictedForeign =
    !!workAuth && /us work authorization|eu\/local work permit|uk right to work|security clearance|must be based in (?!pakistan)/i.test(workAuth);
  const openToPakistan: "yes" | "no" | "unknown" = mentionsPakistan
    ? "yes"
    : restrictedForeign && visaSponsorship !== "yes"
      ? "no"
      : isGlobal || input.category === "courses" || input.category === "competitions" || input.category === "hackathons"
        ? "yes"
        : "unknown";

  const eligibleCountries: string[] = [];
  if (mentionsPakistan) eligibleCountries.push("pakistan");
  if (isGlobal) eligibleCountries.push("worldwide");

  const audience: StructuredOpportunityDescription["classification"]["audience"] =
    input.category === "internships" || input.category === "scholarships" || enrollmentRequired
      ? "student"
      : input.category === "jobs"
        ? "professional"
        : "all";

  const workMode: StructuredOpportunityDescription["classification"]["work_mode"] =
    /\bhybrid\b/i.test(`${input.location ?? ""} ${det?.format ?? ""}`)
      ? "hybrid"
      : input.is_remote
        ? input.category === "jobs" || input.category === "internships"
          ? "remote"
          : "online"
        : input.location
          ? "onsite"
          : "unknown";

  const amountText = input.reward?.trim() || det?.salary || salaryFrom(fullText) || null;
  const fundingType: StructuredOpportunityDescription["compensation"]["funding_type"] =
    /\bfully[- ]funded\b/i.test(`${amountText ?? ""} ${fullText}`)
      ? "fully_funded"
      : /\bpartial/i.test(amountText ?? "")
        ? "partial_funding"
        : input.category === "hackathons" || input.category === "competitions"
          ? amountText
            ? "prize"
            : "unknown"
          : input.category === "courses" && input.is_free
            ? "free_learning"
            : /\bstipend\b/i.test(`${amountText ?? ""} ${fullText}`)
              ? "stipend"
              : input.category === "jobs" || input.category === "internships"
                ? /\bunpaid\b/i.test(fullText)
                  ? "unpaid"
                  : "salary"
                : "unknown";

  const sentences = plainText
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.replace(/^[•\-–*]\s*/, "").trim())
    .filter((s) => s.length >= 20 && !/^(eligibility|requirements?|about the role|overview):?$/i.test(s));
  const summary =
    sentences.slice(0, 2).join(" ").slice(0, 360) ||
    `${input.title}${input.organization ? ` at ${input.organization}` : ""}.`;

  const highlights = dedupeStrings(
    [
      ...(det?.points ?? []),
      ...existingPoints,
      ...(prose.points ?? []),
      amountText ? `Reward / Pay: ${amountText}` : "",
    ].filter(Boolean),
    4,
    110,
  );

  const reqBullets = det?.requirements ?? requirementBullets(body || "", 6);
  const rules = dedupeStrings(
    [
      eduText ? `Education: ${eduText}` : "",
      expStr ? `Experience: ${expStr}` : "",
      workAuth ?? "",
      prose.eligibility ? `Open to ${prose.eligibility}` : "",
    ].filter(Boolean),
    8,
    180,
  );

  return {
    schema_version: STRUCTURED_DESCRIPTION_VERSION,
    enrichment_source: "rule_fallback",
    enriched_at: new Date().toISOString(),
    summary,
    highlights,
    classification: {
      audience,
      experience_level: inferExperienceLevel(input.category, input.title, minYears),
      employment_type: inferEmploymentType(input.category, input.title, det?.employment),
      work_mode: workMode,
      domains: dedupeLower(input.tags.length ? input.tags : extractedSkills, 8),
    },
    requirements: {
      required_skills: requiredSkills,
      preferred_skills: [],
      min_experience_years: minYears,
      max_experience_years: maxYears,
      education_level: eduLevel,
      education_fields: [],
      enrollment_required: enrollmentRequired,
      languages,
      other_requirements: dedupeStrings(reqBullets, 6, 180),
    },
    eligibility: {
      eligible_countries: dedupeLower(eligibleCountries, 10),
      excluded_countries: [],
      must_reside_in: [],
      work_authorization_required: workAuth,
      visa_sponsorship: visaSponsorship,
      open_to_pakistan: openToPakistan,
      min_age: null,
      max_age: null,
      min_gpa: null,
      team_size: null,
      rules,
    },
    compensation: {
      is_paid: fundingType === "unpaid" ? false : fundingType === "salary" || fundingType === "stipend" || fundingType === "fully_funded" ? true : null,
      is_free_to_apply: input.is_free,
      funding_type: fundingType,
      amount_text: amountText,
      perks: dedupeStrings(perks, 8, 80),
    },
    deliverables_or_tasks: dedupeStrings(sentences.slice(0, 4), 4, 180),
  };
}
