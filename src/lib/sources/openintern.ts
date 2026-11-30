import type { OpportunityInput } from "../types";
import { composeDescription, decodeEntities, factDetails } from "../details";
import { inferOpenToPakistanFromLocation } from "../opportunity-trust";
import { extractTags } from "../skills";
import { getJSON } from "./http";
import type { SourceFetchOutput } from "./pool";
import { isTechInternship } from "./remoshift";
import { pastBudget, safeHttpUrl, safeIso, type FetchJson } from "./util";

export type OpenInternPosting = {
  id?: string;
  title?: string;
  location?: string | null;
  posted_at?: string | null;
  apply_url?: string | null;
};

export type OpenInternJob = {
  role_family_id?: string;
  company?: {
    name?: string;
    slug?: string;
    ats?: string;
  };
  title?: string;
  postings?: OpenInternPosting[];
};

export type OpenInternResponse = {
  jobs?: OpenInternJob[];
  page?: number;
  limit?: number;
  total?: number;
  total_pages?: number;
  has_more?: boolean;
};

const DEFAULT_SOURCE_BUDGET_MS = 30_000;
const DEFAULT_MAX_PAGES = 5;

export function parseOpenInternCursor(cursor?: string | null): number {
  const m = cursor?.match(/^page:(\d+)$/);
  const n = m ? Number(m[1]) : 1;
  return Number.isInteger(n) && n >= 1 ? n : 1;
}

/**
 * OpenIntern public tech internship API (https://openintern.dev/api/v1/jobs?region=remote).
 * Aggregates verified tech and engineering internships directly from company ATS systems
 * (Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Recruitee, Rippling, Workday, etc.).
 * Public API openly provided under Apache-2.0 and open-data terms with direct employer apply links.
 */
export async function fetchOpenInternWithCheckpoint(
  opts: {
    fetchJSON?: FetchJson;
    maxPages?: number;
    cursor?: string | null;
    budgetMs?: number;
    paceMs?: number;
  } = {},
): Promise<SourceFetchOutput> {
  const fetchJSON: FetchJson = opts.fetchJSON ?? ((url) => getJSON(url, undefined, 15_000, 500));
  const maxPages = opts.maxPages ?? DEFAULT_MAX_PAGES;
  const budgetMs = opts.budgetMs ?? DEFAULT_SOURCE_BUDGET_MS;
  const paceMs = opts.paceMs ?? 500;
  const startPage = parseOpenInternCursor(opts.cursor);
  const startedAt = Date.now();

  const out = new Map<string, OpportunityInput>();

  for (let page = startPage; page <= maxPages; page++) {
    if (pastBudget(startedAt, budgetMs)) {
      return { items: [...out.values()], nextCursor: `page:${page}`, partial: true };
    }

    const url = `https://openintern.dev/api/v1/jobs?region=remote&limit=100&page=${page}`;
    let data: OpenInternResponse | null = null;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        data = (await fetchJSON(url)) as OpenInternResponse;
        break;
      } catch (e) {
        if (attempt === 1) {
          await new Promise((r) => setTimeout(r, 1_500));
          continue;
        }
        if (page === startPage && out.size === 0) {
          console.warn(`openintern: page ${page} failed: ${(e as Error)?.message}; proceeding to secondary stream`);
          break;
        }
        console.warn(`openintern: page ${page} failed; keeping ${out.size} internships from earlier pages`);
        break;
      }
    }

    if (!data) break;

    const jobs = Array.isArray(data?.jobs) ? data.jobs : [];
    if (jobs.length === 0) {
      break;
    }

    for (const j of jobs) {
      if (!j) continue;
      const org = decodeEntities(j.company?.name ?? "").trim() || "Technology Company";
      const postings = Array.isArray(j.postings) && j.postings.length > 0 ? j.postings : [];

      for (const p of postings) {
        if (!p || !p.apply_url) continue;
        const title = decodeEntities(p.title || j.title || "").trim();
        if (!title || !isTechInternship(title)) continue;

        const jobUrl = safeHttpUrl(p.apply_url);
        if (!jobUrl) continue;

        const rawLoc = decodeEntities(p.location ?? "").trim();
        const location = rawLoc || "Remote";
        const openToPakistan = inferOpenToPakistanFromLocation(location);

        const points: string[] = [
          "Remote Tech Internship",
          location,
          j.company?.ats ? `Via ${j.company.ats}` : null,
        ].filter((x): x is string => !!x);

        const details = factDetails(points, {
          employment: "Internship",
          seniority: "Entry level",
        });

        const description = composeDescription([
          {
            heading: "Overview",
            body: [
              `Remote tech internship at ${org}.`,
              `Location: ${location}.`,
              j.company?.ats ? `Direct application via ${j.company.ats}.` : null,
              "Apply directly on the employer posting via the link.",
            ].filter((x): x is string => !!x),
          },
          {
            heading: "Eligibility & Details",
            body: [
              "Target audience: Students and early-career software/tech applicants.",
              `Eligibility region: ${location}.`,
              "Format: Remote internship.",
            ],
          },
        ]);

        const externalId = String(p.id ?? jobUrl);
        out.set(externalId, {
          source: "openintern",
          external_id: externalId,
          category: "internships",
          title,
          organization: org,
          description,
          url: jobUrl,
          logo_url: null,
          location,
          is_remote: true,
          is_free: true,
          cost_kind: "free_to_apply",
          open_to_pakistan: openToPakistan,
          deadline_state: "rolling",
          reward: null,
          tags: extractTags(title, location, org),
          details,
          starts_at: null,
          deadline: null,
          posted_at: safeIso(p.posted_at),
        } satisfies OpportunityInput);
      }
    }

    if (!data?.has_more || (data.total_pages && page >= data.total_pages)) {
      break;
    }

    if (page < maxPages) {
      if (pastBudget(startedAt, budgetMs)) {
        return { items: [...out.values()], nextCursor: `page:${page + 1}`, partial: true };
      }
      if (paceMs > 0) {
        await new Promise((r) => setTimeout(r, paceMs));
      }
    }
  }

  // Secondary high-quality feed: open ATS community listings (SimplifyJobs verified active remote tech internships)
  try {
    const simplifyUrl =
      "https://raw.githubusercontent.com/SimplifyJobs/Summer2026-Internships/dev/.github/scripts/listings.json";
    const simplifyListings = (await fetchJSON(simplifyUrl)) as Array<{
      id?: string;
      title?: string;
      company_name?: string;
      url?: string;
      active?: boolean;
      locations?: string[];
      date_posted?: number;
    }>;
    if (Array.isArray(simplifyListings)) {
      for (const item of simplifyListings) {
        if (!item.active || !item.url) continue;
        const locs = Array.isArray(item.locations) ? item.locations : [];
        const isRemote = locs.some((l) => /remote/i.test(l)) || /remote/i.test(item.title || "");
        if (!isRemote) continue;

        const title = decodeEntities(item.title || "").trim();
        if (!title || !isTechInternship(title)) continue;
        const jobUrl = safeHttpUrl(item.url);
        if (!jobUrl) continue;

        const org = decodeEntities(item.company_name || "").trim() || "Technology Company";
        const location = locs.join(", ") || "Remote";
        const openToPakistan = inferOpenToPakistanFromLocation(location);

        const points: string[] = ["Remote Tech Internship", location, "Via Verified ATS"];

        const details = factDetails(points, {
          employment: "Internship",
          seniority: "Entry level",
        });

        const description = composeDescription([
          {
            heading: "Overview",
            body: [
              `Remote tech internship at ${org}.`,
              `Location: ${location}.`,
              "Direct employer ATS posting.",
              "Apply directly on the employer posting via the link.",
            ],
          },
          {
            heading: "Eligibility & Details",
            body: [
              "Target audience: Students and early-career software/tech applicants.",
              `Eligibility region: ${location}.`,
              "Format: Remote internship.",
            ],
          },
        ]);

        const externalId = `simplify-${item.id ?? jobUrl}`;
        if (!out.has(externalId) && !out.has(jobUrl)) {
          out.set(externalId, {
            source: "openintern",
            external_id: externalId,
            category: "internships",
            title,
            organization: org,
            description,
            url: jobUrl,
            logo_url: null,
            location,
            is_remote: true,
            is_free: true,
            cost_kind: "free_to_apply",
            open_to_pakistan: openToPakistan,
            deadline_state: "rolling",
            reward: null,
            tags: extractTags(title, location, org),
            details,
            starts_at: null,
            deadline: null,
            posted_at: item.date_posted ? new Date(item.date_posted * 1000).toISOString() : null,
          } satisfies OpportunityInput);
        }
      }
    }
  } catch (e) {
    console.warn(`openintern: simplify listings fallback error: ${(e as Error)?.message}`);
  }

  return { items: [...out.values()], nextCursor: null, partial: false };
}

export async function fetchOpenIntern(
  opts: { fetchJSON?: FetchJson; maxPages?: number; cursor?: string | null; budgetMs?: number; paceMs?: number } = {},
): Promise<OpportunityInput[]> {
  const res = await fetchOpenInternWithCheckpoint(opts);
  return res.items;
}
