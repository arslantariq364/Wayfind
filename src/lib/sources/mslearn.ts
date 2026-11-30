import type { OpportunityInput } from "../types";
import { composeDescription, factDetails, htmlToText } from "../details";
import { extractTags } from "../skills";
import { politeJSON } from "./polite";
import { safeIso, type FetchJson } from "./util";

/*
 * Microsoft Learn Catalog API (official, no key): https://learn.microsoft.com/api/catalog/
 * We use learning paths: free, self-paced and certificate-friendly. The "courses" type is
 * instructor-led paid training, so it is deliberately not used.
 */

type LearningPath = {
  uid: string;
  title: string;
  summary?: string;
  url: string;
  duration_in_minutes: number;
  levels: string[];
  roles: string[];
  products: string[];
  number_of_children: number;
  popularity: number;
  last_modified: string;
};

const ROLES = new Set([
  "student",
  "developer",
  "data-scientist",
  "data-engineer",
  "data-analyst",
  "ai-engineer",
  "security-engineer",
  "devops-engineer",
  "solution-architect",
  // Additional verified tech roles from Microsoft Learn Catalog API (never add parent-guardian / k-12-educator).
  "administrator",
  "security-operations-analyst",
  "database-administrator",
  "platform-engineer",
  "identity-access-admin",
  "support-engineer",
  "network-engineer",
  "ai-edge-engineer",
  "maker",
  "startup-founder",
]);
const MAX_PATHS = 360;

export async function fetchMicrosoftLearn(opts: { fetchJSON?: FetchJson } = {}): Promise<OpportunityInput[]> {
  const url = "https://learn.microsoft.com/api/catalog/?type=learningPaths&locale=en-us";
  const data = (opts.fetchJSON
    ? await opts.fetchJSON(url)
    : await politeJSON<{ learningPaths: LearningPath[] }>(url, { robots: false, timeoutMs: 60_000 })) as {
    learningPaths: LearningPath[];
  };

  return data.learningPaths
    .filter((p) => p.levels.some((l) => l === "beginner" || l === "intermediate"))
    .filter((p) => p.roles.some((r) => ROLES.has(r)))
    .sort((a, b) => b.popularity - a.popularity)
    .slice(0, MAX_PATHS)
    .map((p) => {
      const hours = p.duration_in_minutes / 60;
      const length = hours >= 1 ? `about ${Math.round(hours)} hour${Math.round(hours) === 1 ? "" : "s"}` : `${p.duration_in_minutes} minutes`;
      const level = p.levels.includes("beginner") ? "Beginner" : "Intermediate";
      const products = p.products.map((x) => x.replace(/-/g, " "));
      const roleLabels = p.roles
        .filter((r) => ROLES.has(r))
        .map((r) =>
          r
            .split("-")
            .map((w) => (w === "ai" ? "AI" : w === "devops" ? "DevOps" : w[0]!.toUpperCase() + w.slice(1)))
            .join(" "),
        );
      const cleanSummary = htmlToText(p.summary, 1200);
      const extractedTags = extractTags(p.title, products.join(" "), p.roles.join(" "), cleanSummary);
      const fallbackProducts = extractedTags.length ? [] : products.slice(0, 3).map((x) => x.toLowerCase());
      return {
        source: "mslearn",
        external_id: p.uid,
        category: "courses",
        title: p.title,
        organization: "Microsoft Learn",
        description: composeDescription([
          {
            heading: "Eligibility & Audience",
            body: [
              `Level: ${level}${level === "Beginner" ? " (no advanced prerequisites)" : " (foundational knowledge recommended)"}`,
              roleLabels.length ? `Target roles: ${roleLabels.join(", ")}` : null,
              "Free, self-paced online learning path open to learners worldwide.",
            ].filter((x): x is string => !!x),
          },
          {
            heading: "Course Details",
            body: [
              `Structure: ${p.number_of_children} module${p.number_of_children === 1 ? "" : "s"} · ${length}`,
              products.length ? `Technologies covered: ${products.slice(0, 6).join(", ")}` : null,
              "Completion reward: Microsoft Learn XP & badge.",
            ].filter((x): x is string => !!x),
          },
          { heading: "Overview", body: cleanSummary },
        ]),
        url: p.url.replace(/\?WT\.mc_id=api_CatalogApi$/, ""),
        logo_url: null,
        location: "Online",
        is_remote: true,
        is_free: true,
        cost_kind: "free_programme",
        open_to_pakistan: "yes",
        reward: "Free · Microsoft Learn badge",
        tags: [
          ...new Set([
            ...extractedTags,
            ...fallbackProducts,
            ...(level === "Beginner" ? ["beginner friendly"] : []),
          ]),
        ],
        details: factDetails(
          [
            `Free · self-paced · ${level}`,
            `${p.number_of_children} module${p.number_of_children === 1 ? "" : "s"} · ${length}`,
            products.length ? `Covers: ${products.slice(0, 3).join(", ")}` : null,
            "Microsoft Learn badge on completion",
          ],
          { format: "Self-paced", level, duration: length },
        ),
        starts_at: null,
        deadline: null,
        posted_at: safeIso(p.last_modified),
      } satisfies OpportunityInput;
    });
}
