import type { OpportunityInput } from "../types";
import { buildJobDescription, decodeEntities, htmlToText, jobDetails } from "../details";
import { inferOpenToPakistanFromLocation } from "../opportunity-trust";
import { extractTags } from "../skills";
import { isTechRole } from "../tech";
import { getJSON } from "./http";
import type { SourceFetchOutput } from "./pool";
import { asArray, pastBudget, safeHttpUrl, safeIso, type FetchJson } from "./util";

type HimalayasJob = {
  guid?: string;
  title?: string;
  excerpt?: string;
  companyName?: string;
  companyLogo?: string;
  employmentType?: string;
  minSalary?: number | null;
  maxSalary?: number | null;
  currency?: string | null;
  salaryPeriod?: string | null;
  seniority?: string[];
  locationRestrictions?: string[];
  timezoneRestrictions?: number[];
  categories?: string[];
  parentCategories?: string[];
  description?: string;
  pubDate?: number | string;
  expiryDate?: number | string | null;
  applicationLink?: string;
};

type HimalayasResponse = {
  nextCursor?: string | null;
  jobs?: HimalayasJob[];
};

const DEFAULT_SOURCE_BUDGET_MS = 120_000;
const ISO2_CODE_RE = /^[A-Z]{2}$/;

function formatSalary(j: HimalayasJob): string | null {
  const min = typeof j.minSalary === "number" && j.minSalary > 0 ? j.minSalary : null;
  const max = typeof j.maxSalary === "number" && j.maxSalary > 0 ? j.maxSalary : null;
  if (!min && !max) return null;
  const currency = (j.currency ?? "USD").trim() || "USD";
  const period = j.salaryPeriod ? `/${j.salaryPeriod.toLowerCase()}` : "";
  if (min && max && max !== min) {
    return `${min.toLocaleString("en-US")}–${max.toLocaleString("en-US")} ${currency}${period}`;
  }
  const amount = (min ?? max)!;
  return `${amount.toLocaleString("en-US")} ${currency}${period}`;
}

function parseEpochMs(value: number | string | null | undefined): number | null {
  if (value == null) return null;
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return value < 10_000_000_000 ? value * 1000 : value;
  }
  const parsed = Date.parse(String(value));
  return Number.isFinite(parsed) ? parsed : null;
}

function eligibilityFromRestrictions(restrictions: string[]): { location: string; openToPakistan: "yes" | "no" | "unknown" } {
  const cleaned = restrictions.map((r) => decodeEntities(String(r)).trim()).filter(Boolean);
  if (cleaned.length === 0) {
    return { location: "Worldwide", openToPakistan: "yes" };
  }
  const location = cleaned.join(", ");
  const inferred = inferOpenToPakistanFromLocation(location);
  if (inferred !== "unknown") {
    return { location, openToPakistan: inferred };
  }
  // Himalayas puts ISO-2 country codes in locationRestrictions; non-PK codes exclude Pakistan.
  if (cleaned.every((entry) => ISO2_CODE_RE.test(entry) && entry !== "PK")) {
    return { location, openToPakistan: "no" };
  }
  return { location, openToPakistan: "unknown" };
}

/**
 * Himalayas official public Remote Jobs API (https://himalayas.app/jobs/api).
 * Checked robots.txt and public JSON endpoint on 2026-11-27: allowed for WayfindBot.
 */
export async function fetchHimalayasWithCheckpoint(
  opts: {
    fetchJSON?: FetchJson;
    maxPages?: number;
    cursor?: string | null;
    budgetMs?: number;
    now?: Date;
  } = {},
): Promise<SourceFetchOutput> {
  const fetchJSON: FetchJson = opts.fetchJSON ?? ((url) => getJSON(url));
  const maxPages = opts.maxPages ?? 15;
  const budgetMs = opts.budgetMs ?? DEFAULT_SOURCE_BUDGET_MS;
  const nowMs = (opts.now ?? new Date()).getTime();
  const startedAt = Date.now();

  const out = new Map<string, OpportunityInput>();
  let currentCursor: string | null = opts.cursor ?? null;

  for (let page = 0; page < maxPages; page++) {
    if (pastBudget(startedAt, budgetMs)) {
      return { items: [...out.values()], nextCursor: currentCursor, partial: true };
    }
    const url = currentCursor
      ? `https://himalayas.app/jobs/api?limit=20&cursor=${encodeURIComponent(currentCursor)}`
      : "https://himalayas.app/jobs/api?limit=20";

    let data: HimalayasResponse;
    try {
      data = (await fetchJSON(url)) as HimalayasResponse;
    } catch (error) {
      if (page === 0) throw error;
      console.warn(`himalayas: page ${page + 1} failed; keeping ${out.size} jobs`);
      return { items: [...out.values()], nextCursor: currentCursor, partial: true };
    }

    const jobs = asArray<HimalayasJob>(data?.jobs);
    for (const j of jobs) {
      const expiryMs = parseEpochMs(j.expiryDate);
      if (expiryMs != null && expiryMs < nowMs) continue;

      const title = decodeEntities(j.title ?? "").trim();
      if (!title || !isTechRole(title)) continue;

      const applicationUrl = safeHttpUrl(j.applicationLink);
      if (!applicationUrl) continue;

      const org = decodeEntities(j.companyName ?? "").trim() || null;
      const seniority = asArray<string>(j.seniority).join(" ");
      const isIntern = /\bintern(ship)?\b|trainee|apprentice/i.test(`${title} ${j.employmentType ?? ""} ${seniority}`);
      const { location, openToPakistan } = eligibilityFromRestrictions(asArray<string>(j.locationRestrictions));
      const reward = formatSalary(j);
      const html = j.description || j.excerpt || "";
      const types = [j.employmentType ?? "", ...asArray<string>(j.seniority)].filter(Boolean);
      const details = jobDetails({ title, html, types, salary: reward ?? undefined });
      const description = buildJobDescription({ html, details, location, isRemote: true });
      const plain = htmlToText(html, 8_000);
      const externalId = String(j.guid || applicationUrl);

      out.set(externalId, {
        source: "himalayas",
        external_id: externalId,
        category: isIntern ? "internships" : "jobs",
        title,
        organization: org,
        description,
        url: applicationUrl,
        logo_url: safeHttpUrl(j.companyLogo),
        location,
        is_remote: true,
        is_free: true,
        cost_kind: "free_to_apply",
        open_to_pakistan: openToPakistan,
        deadline_state: "rolling",
        reward: reward ?? details.salary ?? null,
        tags: extractTags(
          title,
          asArray<string>(j.categories).join(" "),
          asArray<string>(j.parentCategories).join(" "),
          plain,
        ),
        details,
        starts_at: null,
        deadline: null,
        posted_at: safeIso(parseEpochMs(j.pubDate)),
      } satisfies OpportunityInput);
    }

    const next = typeof data?.nextCursor === "string" && data.nextCursor.trim() ? data.nextCursor.trim() : null;
    if (!next || next === currentCursor) {
      return { items: [...out.values()], nextCursor: null, partial: false };
    }
    currentCursor = next;
  }

  return { items: [...out.values()], nextCursor: null, partial: false };
}

export async function fetchHimalayas(opts: { fetchJSON?: FetchJson; maxPages?: number } = {}): Promise<OpportunityInput[]> {
  const res = await fetchHimalayasWithCheckpoint(opts);
  return res.items;
}
