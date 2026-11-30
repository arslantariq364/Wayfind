import type { StructuredOpportunityDescription } from "@/lib/opportunity-schema";
import type { Category, Profile } from "@/lib/types";

export type MatchableOpportunity = {
  id: string;
  category: Category;
  title: string;
  organization?: string | null;
  description?: string | null;
  tags: string[];
  location: string | null;
  is_remote: boolean;
  is_free?: boolean;
  reward?: string | null;
  starts_at?: string | null;
  ends_at?: string | null;
  deadline: string | null;
  posted_at: string | null;
  open_to_pakistan?: string | null;
};

export type MatchProfile = Pick<
  Profile,
  "skills" | "interests" | "preferred_categories" | "user_type" | "location" | "country" | "open_to_remote"
> &
  Partial<Pick<Profile, "headline" | "current_level" | "education" | "goals" | "experience" | "resume_summary" | "ai_profile">>;

export type SeniorityTier = "beginner" | "entry" | "intern" | "mid" | "senior" | "lead";

export type EducationLevel =
  | "none"
  | "high_school"
  | "undergraduate"
  | "bachelors"
  | "masters"
  | "phd"
  | "any"
  | "unknown";

export const EDUCATION_RANK: Record<EducationLevel, number> = {
  none: 0,
  high_school: 1,
  undergraduate: 2,
  bachelors: 3,
  masters: 4,
  phd: 5,
  any: -1,
  unknown: -1,
};

export type NormalizedUser = {
  userType: "student" | "professional";
  isCurrentlyEnrolled: boolean;
  experienceYears: number;
  internshipCount: number;
  seniority: SeniorityTier;
  educationLevel: EducationLevel;
  educationRank: number;
  educationFields: Set<string>;
  hasTechEducation: boolean;
  country: string | null;
  city: string | null;
  placeTokens: string[];
  openToRemote: boolean;
  knownLanguages: Set<string>;
  exactSkills: Set<string>;
  expandedSkills: Set<string>;
  domains: Set<string>;
  goalTokens: Set<string>;
  gapSkills: Set<string>;
  gapDomains: Set<string>;
  learningInterests: Set<string>;
  preferredCategories: Set<Category>;
};

export type EligibilityRuleId =
  | "active_window"
  | "country_access"
  | "residency_work_auth"
  | "required_language"
  | "enrollment_audience"
  | "education_floor"
  | "experience_floor";

export type EligibilityVerdict = "pass" | "warn" | "block";

export type EligibilityCheck = {
  rule: EligibilityRuleId;
  label: string;
  verdict: EligibilityVerdict;
  detail: string;
};

export type EligibilityStatus = "eligible" | "conditional" | "ineligible";

export type EligibilityReport = {
  status: EligibilityStatus;
  scoreCap: number;
  softPenalty: number;
  blockers: EligibilityCheck[];
  warnings: EligibilityCheck[];
  passed: EligibilityCheck[];
};

export type LayerScore = {
  earned: number;
  max: number;
  ratio: number;
  note: string | null;
};

export type SkillsLayerScore = LayerScore & {
  matchedRequired: string[];
  missingRequired: string[];
  matchedPreferred: string[];
  matchedGaps: string[];
  requiredCoverage: number | null;
};

export type DomainLayerScore = LayerScore & {
  matchedDomains: string[];
  categoryMatched: boolean;
};

export type MatchTier = "strong" | "good" | "stretch" | "ineligible";

export type MatchEvaluation = {
  score: number;
  rawScore: number;
  tier: MatchTier;
  eligibility: EligibilityReport;
  layers: {
    skills: SkillsLayerScore;
    domain: DomainLayerScore;
    experience: LayerScore;
    geography: LayerScore;
  };
  reasons: string[];
};

export type CategoryWeights = {
  skills: number;
  domain: number;
  experience: number;
  geography: number;
};

/** Minimum match score (%) required for a course to be shown or recommended to a user. */
export const COURSE_MIN_MATCH_SCORE = 65;

/** Category-aware weight matrix. Every row sums strictly to 100. */
export const CATEGORY_WEIGHTS: Record<Category, CategoryWeights> = {
  jobs: { skills: 60, domain: 12, experience: 20, geography: 8 },
  internships: { skills: 55, domain: 15, experience: 22, geography: 8 },
  scholarships: { skills: 20, domain: 30, experience: 40, geography: 10 },
  research: { skills: 45, domain: 25, experience: 22, geography: 8 },
  hackathons: { skills: 55, domain: 30, experience: 5, geography: 10 },
  competitions: { skills: 65, domain: 25, experience: 10, geography: 0 },
  courses: { skills: 70, domain: 15, experience: 15, geography: 0 },
  events: { skills: 20, domain: 45, experience: 5, geography: 30 },
};

export type NormalizedOpportunityContext = {
  opp: MatchableOpportunity;
  structured: StructuredOpportunityDescription;
  nowMs: number;
};
