import type { OpportunityDetails } from "./details";

export const CATEGORIES = [
  "internships",
  "jobs",
  "research",
  "hackathons",
  "scholarships",
  "courses",
  "competitions",
  "events",
] as const;

export type Category = (typeof CATEGORIES)[number];

export type CostKind = "free_programme" | "free_to_apply" | "paid" | "unknown";
export type DeadlineState = "dated" | "rolling" | "check_source" | "closed_season";
export type EnrichmentSource = "pending" | "gemini" | "rule_fallback";
export type OpenToPakistan = "yes" | "no" | "unknown";
export type RawSourceRef = { source: string; external_id: string; url: string };

export type Opportunity = {
  id: string;
  source: string;
  external_id: string;
  category: Category;
  title: string;
  organization: string | null;
  description: string | null;
  /** Raw description text from the upstream fetcher, preserved across Gemini enrichment. */
  source_description?: string | null;
  url: string;
  logo_url: string | null;
  location: string | null;
  is_remote: boolean;
  is_free: boolean;
  cost_kind?: CostKind;
  deadline_state?: DeadlineState;
  source_hash?: string | null;
  last_seen_at?: string | null;
  canonical_key?: string | null;
  /** Every dedupe key this row matched on (canonical URL and/or title+org+start day). */
  dedupe_keys?: string[];
  enrichment_source?: EnrichmentSource;
  open_to_pakistan?: OpenToPakistan;
  raw_sources?: RawSourceRef[];
  reward: string | null;
  tags: string[];
  starts_at: string | null;
  /** When the event/contest finishes, when the source states it. */
  ends_at: string | null;
  deadline: string | null;
  posted_at: string | null;
  created_at: string;
  updated_at?: string;
};

/** Shape produced by source fetchers before it hits the DB. */
export type OpportunityInput = Omit<Opportunity, "id" | "created_at" | "ends_at" | "updated_at"> & {
  ends_at?: string | null;
  /**
   * Facts a fetcher read from the source (src/lib/details.ts). Not a column: the sync writes
   * `details.points` as the first lines of `description`, where the card reads them back.
   */
  details?: OpportunityDetails;
};

export type Profile = {
  id: string;
  email: string | null;
  full_name: string | null;
  avatar_url: string | null;
  avatar_preset: string | null;
  user_type: "student" | "professional";
  headline: string | null;
  current_level: string | null;
  education: string | null;
  goals: string | null;
  location: string | null;
  country: string | null;
  open_to_remote: boolean;
  skills: string[];
  interests: string[];
  preferred_categories: Category[];
  experience: ExperienceItem[];
  resume_path: string | null;
  resume_summary: string | null;
  ai_profile: ResumeAnalysis | null;
  onboarded: boolean;
  plan: "free" | "pro";
  email_notifications: boolean;
  created_at: string;
};

export type ExperienceItem = {
  title: string;
  organization: string;
  period?: string;
  summary?: string;
};

export const NOT_A_RESUME_HEADLINE = "Not a resume/cv please enter correct cv";

export function isNotResumeAnalysis(a: ResumeAnalysis | null | undefined): boolean {
  if (!a) return false;
  if (a.is_resume === false) return true;
  return /^not a resume/i.test(a.headline?.trim() ?? "");
}

/** Check if user has completed onboarding or has existing profile setup (skills, resume, name + categories). */
export function isProfileOnboarded(
  profile:
    | {
        onboarded?: boolean | null;
        skills?: unknown[] | null;
        resume_path?: string | null;
        resume_summary?: string | null;
        preferred_categories?: unknown[] | null;
        full_name?: string | null;
      }
    | null
    | undefined,
): boolean {
  if (!profile) return false;
  if (profile.onboarded) return true;

  // Has added skills
  if (Array.isArray(profile.skills) && profile.skills.length > 0) return true;

  // Has saved resume path or resume summary
  if (Boolean(profile.resume_path || profile.resume_summary)) return true;

  // Has configured full name and selected preferred categories
  if (
    Boolean(profile.full_name?.trim()) &&
    Array.isArray(profile.preferred_categories) &&
    profile.preferred_categories.length > 0
  ) {
    return true;
  }

  return false;
}

export type ResumeAnalysis = {
  is_resume?: boolean;
  full_name: string;
  headline: string;
  user_type: "student" | "professional";
  current_level: string;
  education: string;
  university?: string;
  location: string;
  country: string;
  goal?: string;
  experience_years?: number;
  skills: string[];
  interests: string[];
  // Legacy optional fields from earlier analyses
  summary?: string;
  experience?: ExperienceItem[];
  suggested_categories?: Category[];
  strengths?: string[];
  gaps?: string[];
  /** Hash of the resume text this analysis came from (lets a re-upload skip Gemini). */
  source_hash?: string;
  /** Hash of manual skills + interests + goal used to compute `gaps`. */
  gaps_hash?: string;
};

export type Match = { opportunity_id: string; score: number; reasons: string[] };

export type Notification = {
  id: string;
  opportunity_id: string | null;
  type: string;
  title: string;
  body: string | null;
  read_at: string | null;
  created_at: string;
};
