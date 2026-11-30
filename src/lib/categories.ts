import { CATEGORIES, type Category } from "./types";

export const CATEGORY_META: Record<
  Category,
  {
    label: string;
    singular: string;
    /** Short name for the card's corner tag. */
    short: string;
    /** What this kind of opportunity is, in two or three words, shown next to the short name. */
    tagline: string;
    blurb: string;
    audience: "student" | "professional" | "both";
  }
> = {
  internships: {
    label: "Internships",
    singular: "Internship",
    short: "Internship",
    tagline: "Work experience",
    blurb: "Paid and unpaid internships, remote and on-site.",
    audience: "student",
  },
  jobs: {
    label: "Jobs",
    singular: "Job",
    short: "Job",
    tagline: "Paid role",
    blurb: "Full-time, part-time and contract roles.",
    audience: "professional",
  },
  research: {
    label: "Research",
    singular: "Research program",
    short: "Research",
    tagline: "Lab & fellowship",
    blurb: "Summer research programs, fellowships and research roles.",
    audience: "both",
  },
  hackathons: {
    label: "Hackathons",
    singular: "Hackathon",
    short: "Hackathon",
    tagline: "Build & compete",
    blurb: "Online and in-person hackathons, filtered for you.",
    audience: "both",
  },
  scholarships: {
    label: "Scholarships",
    singular: "Scholarship",
    short: "Scholarship",
    tagline: "Funded study",
    blurb: "Fully and partially funded scholarships worldwide.",
    audience: "student",
  },
  courses: {
    label: "Courses",
    singular: "Course",
    short: "Course",
    tagline: "Learn a skill",
    blurb: "Free and paid courses matched to your skill gaps.",
    audience: "both",
  },
  competitions: {
    label: "Coding Contests",
    singular: "Contest",
    short: "Contest",
    tagline: "Coding challenge",
    blurb: "Codeforces, Kaggle, and LeetCode, CodeChef and AtCoder via CLIST.",
    audience: "both",
  },
  events: {
    label: "Events",
    singular: "Event",
    short: "Event",
    tagline: "Meet & learn",
    blurb: "DevFests, Build with AI days, workshops and meetups across tech communities and campuses.",
    audience: "both",
  },
};

export function isCategory(v: string): v is Category {
  return v in CATEGORY_META;
}

/**
 * Returns the user's selected/accessible portal categories in canonical order.
 * Falls back to all categories only if a legacy profile has no valid categories saved.
 */
export function getAllowedCategories(preferred?: readonly string[] | null): Category[] {
  const valid = new Set((preferred ?? []).filter((c): c is Category => isCategory(c)));
  if (valid.size === 0) return [...CATEGORIES];
  return CATEGORIES.filter((c) => valid.has(c));
}

export function isCategoryAllowed(category: Category, preferred?: readonly string[] | null): boolean {
  return getAllowedCategories(preferred).includes(category);
}
