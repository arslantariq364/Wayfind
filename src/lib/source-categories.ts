import type { Category } from "./types";

/**
 * Which categories each source may publish into. The sync checks every listing against this
 * before saving, so a mistake in one fetcher (e.g. a company job titled "Research Scientist"
 * landing in Research) is corrected or rejected instead of reaching students.
 * `fallback` is where a listing goes when its category is not allowed for that source.
 */
export const SOURCE_CATEGORIES: Record<string, { allowed: readonly Category[]; fallback: Category | null }> = {
  arbeitnow: { allowed: ["jobs", "internships"], fallback: "jobs" },
  remotive: { allowed: ["jobs", "internships"], fallback: "jobs" },
  himalayas: { allowed: ["jobs", "internships"], fallback: "jobs" },
  jobicy: { allowed: ["jobs", "internships"], fallback: "jobs" },
  remoteok: { allowed: ["jobs", "internships"], fallback: "jobs" },
  workingnomads: { allowed: ["jobs", "internships"], fallback: "jobs" },
  weworkremotely: { allowed: ["jobs", "internships"], fallback: "jobs" },
  remoshift: { allowed: ["jobs", "internships"], fallback: "jobs" },
  openintern: { allowed: ["internships"], fallback: "internships" },
  devpost: { allowed: ["hackathons"], fallback: "hackathons" },
  mlh: { allowed: ["hackathons"], fallback: "hackathons" },
  unstop: { allowed: ["hackathons", "competitions"], fallback: null },
  gdg: { allowed: ["events", "hackathons", "competitions"], fallback: "events" },
  cncf: { allowed: ["events"], fallback: "events" },
  codeforces: { allowed: ["competitions"], fallback: "competitions" },
  atcoder: { allowed: ["competitions"], fallback: "competitions" },
  clist: { allowed: ["competitions"], fallback: "competitions" },
  kaggle: { allowed: ["competitions"], fallback: "competitions" },
  mslearn: { allowed: ["courses"], fallback: "courses" },
  opendata: { allowed: ["research"], fallback: "research" },
  // Hand-checked list: every category is possible, each entry sets its own.
  curated: { allowed: ["scholarships", "research", "courses", "competitions", "events", "internships", "hackathons", "jobs"], fallback: null },
};

/** The category to store, or null to drop the listing. Unknown sources keep what they set. */
export function verifiedCategory(source: string, category: Category): Category | null {
  const rule = SOURCE_CATEGORIES[source];
  if (!rule || rule.allowed.includes(category)) return category;
  return rule.fallback;
}
