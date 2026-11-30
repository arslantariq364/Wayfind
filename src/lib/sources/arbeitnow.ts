import type { OpportunityInput } from "../types";
import { extractTags } from "../skills";
import { buildJobDescription, decodeEntities, htmlToText, jobDetails } from "../details";
import { isTechRole } from "../tech";
import type { SourceFetchOutput } from "./pool";
import { asArray, defaultFetchJson, pastBudget, safeHttpUrl, safeIso, type FetchJson } from "./util";

type ArbeitnowJob = {
  slug: string;
  company_name: string;
  title: string;
  description: string;
  remote: boolean;
  url: string;
  tags: string[];
  job_types: string[];
  location: string;
  created_at: number;
};

/** One source may not consume the whole serverless route; partial results beat none. */
const DEFAULT_SOURCE_BUDGET_MS = 150_000;

/**
 * Arbeitnow public job board API (Europe-focused, many remote). Tech roles only: about a
 * quarter of the board is tech, so four pages (~1,200 postings) are read to find them.
 * Every listing here is a paid position at a company, so it is a job, or an internship when
 * the posting says so (intern, Praktikum, Werkstudent, trainee). A "Research Scientist" job
 * is still a job: the Research category is for research programmes and fellowships.
 */
export function parsePageCursor(cursor?: string | null): number {
  const m = cursor?.match(/^page:(\d+)$/);
  const n = m ? Number(m[1]) : 1;
  return Number.isInteger(n) && n >= 1 ? n : 1;
}

export async function fetchArbeitnowWithCheckpoint(
  pages = 4,
  opts: { fetchJSON?: FetchJson; budgetMs?: number; cursor?: string | null; paceMs?: number } = {},
): Promise<SourceFetchOutput> {
  const fetchJSON: FetchJson = opts.fetchJSON ?? defaultFetchJson;
  const budgetMs = opts.budgetMs ?? DEFAULT_SOURCE_BUDGET_MS;
  const paceMs = opts.paceMs ?? (opts.fetchJSON ? 1_000 : 0);
  const startPage = parsePageCursor(opts.cursor);
  if (startPage > pages) {
    return { items: [], nextCursor: null, partial: false };
  }
  const startedAt = Date.now();
  const out = new Map<string, OpportunityInput>();

  for (let page = startPage; page <= pages; page++) {
    if (pastBudget(startedAt, budgetMs)) {
      return { items: [...out.values()], nextCursor: `page:${page}`, partial: true };
    }
    let data: { data?: ArbeitnowJob[] };
    try {
      data = (await fetchJSON(`https://www.arbeitnow.com/api/job-board-api?page=${page}`)) as { data?: ArbeitnowJob[] };
    } catch (e) {
      if (page === startPage) throw e;
      // A failed later page keeps the jobs already parsed and checkpoints where to resume.
      console.warn(`arbeitnow: page ${page} failed; keeping ${out.size} jobs from earlier pages`);
      return { items: [...out.values()], nextCursor: `page:${page}`, partial: true };
    }
    const jobs = asArray<ArbeitnowJob>(data?.data);
    for (const j of jobs) {
      // Wayfind lists tech opportunities only (see src/lib/tech.ts).
      if (!isTechRole(j.title)) continue;
      const types = asArray<string>(j.job_types).join(" ");
      const isIntern = /\bintern(ship)?\b|praktik|werkstudent|working student|trainee|ausbildung|student college/i.test(`${j.title} ${types}`);
      // Lever's public demo company posts fake "testing jobs"; never show them.
      if (/lever implementation training|these jobs are testing jobs/i.test(`${j.company_name} ${j.description}`)) continue;
      const title = decodeEntities(j.title).trim();
      const org = decodeEntities(j.company_name).trim();
      const url = safeHttpUrl(j.url);
      // One malformed record must not lose the whole source.
      if (!title || !url) continue;
      const location = j.location || (j.remote ? "Remote" : null);
      const details = jobDetails({ title, html: j.description, types: asArray<string>(j.job_types) });
      const fullPlain = htmlToText(j.description, 12_000);
      const description = buildJobDescription({ html: j.description, details, location, isRemote: j.remote });
      out.set(j.slug, {
        source: "arbeitnow",
        external_id: j.slug,
        category: isIntern ? "internships" : "jobs",
        title,
        organization: org,
        description,
        url,
        logo_url: null,
        location,
        is_remote: j.remote,
        is_free: true,
        cost_kind: "free_to_apply",
        deadline_state: "rolling",
        reward: details.salary ?? null,
        tags: extractTags(title, asArray<string>(j.tags).join(" "), fullPlain),
        details,
        starts_at: null,
        deadline: null,
        posted_at: safeIso(typeof j.created_at === "number" ? j.created_at * 1000 : j.created_at) ?? null,
      });
    }
    if (jobs.length === 0) break;
    if (page < pages) {
      if (pastBudget(startedAt, budgetMs)) {
        return { items: [...out.values()], nextCursor: `page:${page + 1}`, partial: true };
      }
      if (paceMs > 0) await new Promise((r) => setTimeout(r, paceMs));
    }
  }
  return { items: [...out.values()], nextCursor: null, partial: false };
}

export async function fetchArbeitnow(
  pages = 4,
  opts: { fetchJSON?: FetchJson; budgetMs?: number; cursor?: string | null; paceMs?: number } = {},
): Promise<OpportunityInput[]> {
  const res = await fetchArbeitnowWithCheckpoint(pages, opts);
  return res.items;
}
