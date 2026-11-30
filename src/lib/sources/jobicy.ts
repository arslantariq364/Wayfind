import type { OpportunityInput } from "../types";
import { buildJobDescription, decodeEntities, htmlToText, jobDetails } from "../details";
import { inferOpenToPakistanFromLocation } from "../opportunity-trust";
import { extractTags } from "../skills";
import { isTechRole } from "../tech";
import { getJSON } from "./http";
import type { SourceFetchOutput } from "./pool";
import { pastBudget, safeHttpUrl, safeIso, type FetchJson } from "./util";

type JobicyJob = {
  id?: number | string;
  url?: string;
  jobTitle?: string;
  companyName?: string;
  companyLogo?: string;
  jobIndustry?: string | string[];
  jobType?: string | string[];
  jobGeo?: string;
  jobLevel?: string;
  jobExcerpt?: string;
  jobDescription?: string;
  pubDate?: string;
};

type JobicyResponse = {
  hasMore?: boolean;
  nextCursor?: string | null;
  jobs?: JobicyJob[];
};

const DEFAULT_SOURCE_BUDGET_MS = 90_000;

function toStringList(value: string | string[] | undefined): string[] {
  if (Array.isArray(value)) return value.map((v) => decodeEntities(String(v)).trim()).filter(Boolean);
  if (typeof value === "string" && value.trim()) return [decodeEntities(value).trim()];
  return [];
}

/**
 * Jobicy official public Remote Jobs API v2 (https://jobicy.com/api/v2/remote-jobs).
 * Verified 2026-11-27: official documented public JSON endpoint (per-domain paced via http.ts).
 */
export async function fetchJobicyWithCheckpoint(
  opts: {
    fetchJSON?: FetchJson;
    maxPages?: number;
    cursor?: string | null;
    budgetMs?: number;
  } = {},
): Promise<SourceFetchOutput> {
  const fetchJSON: FetchJson = opts.fetchJSON ?? ((url) => getJSON(url));
  const maxPages = opts.maxPages ?? 4;
  const budgetMs = opts.budgetMs ?? DEFAULT_SOURCE_BUDGET_MS;
  const startedAt = Date.now();

  const out = new Map<string, OpportunityInput>();
  let currentCursor: string | null = opts.cursor ?? null;

  for (let page = 0; page < maxPages; page++) {
    if (pastBudget(startedAt, budgetMs)) {
      return { items: [...out.values()], nextCursor: currentCursor, partial: true };
    }
    const url = currentCursor
      ? `https://jobicy.com/api/v2/remote-jobs?count=50&cursor=${encodeURIComponent(currentCursor)}`
      : "https://jobicy.com/api/v2/remote-jobs?count=50";

    let data: JobicyResponse;
    try {
      data = (await fetchJSON(url)) as JobicyResponse;
    } catch (error) {
      if (page === 0) throw error;
      console.warn(`jobicy: page ${page + 1} failed; keeping ${out.size} jobs`);
      return { items: [...out.values()], nextCursor: currentCursor, partial: true };
    }

    const jobs = Array.isArray(data?.jobs) ? data.jobs : [];
    for (const j of jobs) {
      const title = decodeEntities(j.jobTitle ?? "").trim();
      if (!title || !isTechRole(title)) continue;

      const jobUrl = safeHttpUrl(j.url);
      if (!jobUrl) continue;

      const org = decodeEntities(j.companyName ?? "").trim() || null;
      const types = toStringList(j.jobType);
      const industries = toStringList(j.jobIndustry);
      const isIntern = /\bintern(ship)?\b|trainee|apprentice/i.test(`${title} ${types.join(" ")} ${j.jobLevel ?? ""}`);
      const location = decodeEntities(j.jobGeo ?? "").trim() || null;
      const openToPakistan = inferOpenToPakistanFromLocation(location);
      const html = j.jobDescription || j.jobExcerpt || "";
      const details = jobDetails({ title, html, types });
      const description = buildJobDescription({ html, details, location, isRemote: true });
      const plain = htmlToText(html, 8_000);
      const externalId = String(j.id ?? jobUrl);

      out.set(externalId, {
        source: "jobicy",
        external_id: externalId,
        category: isIntern ? "internships" : "jobs",
        title,
        organization: org,
        description,
        url: jobUrl,
        logo_url: safeHttpUrl(j.companyLogo),
        location,
        is_remote: true,
        is_free: true,
        cost_kind: "free_to_apply",
        open_to_pakistan: openToPakistan,
        deadline_state: "rolling",
        reward: details.salary ?? null,
        tags: extractTags(title, industries.join(" "), plain),
        details,
        starts_at: null,
        deadline: null,
        posted_at: safeIso(j.pubDate),
      } satisfies OpportunityInput);
    }

    const next =
      data?.hasMore && typeof data.nextCursor === "string" && data.nextCursor.trim()
        ? data.nextCursor.trim()
        : null;
    if (!next || next === currentCursor) {
      return { items: [...out.values()], nextCursor: null, partial: false };
    }
    currentCursor = next;
  }

  return { items: [...out.values()], nextCursor: null, partial: false };
}

export async function fetchJobicy(opts: { fetchJSON?: FetchJson; maxPages?: number } = {}): Promise<OpportunityInput[]> {
  const res = await fetchJobicyWithCheckpoint(opts);
  return res.items;
}
