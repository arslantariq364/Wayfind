import type { OpportunityInput } from "../types";
import { buildJobDescription, decodeEntities, htmlToText, jobDetails } from "../details";
import { inferOpenToPakistanFromLocation } from "../opportunity-trust";
import { extractTags } from "../skills";
import { isTechRole } from "../tech";
import { getJSON } from "./http";
import { asArray, safeHttpUrl, safeIso, type FetchJson } from "./util";

type WorkingNomadsJob = {
  url?: string;
  title?: string;
  description?: string;
  company_name?: string;
  category_name?: string;
  tags?: string;
  location?: string;
  pub_date?: string;
};

/**
 * Working Nomads public exposed jobs API (https://www.workingnomads.com/api/exposed_jobs).
 * Checked robots.txt on 2026-11-27: Disallow is empty (crawling allowed).
 */
export async function fetchWorkingNomads(opts: { fetchJSON?: FetchJson } = {}): Promise<OpportunityInput[]> {
  const fetchJSON: FetchJson = opts.fetchJSON ?? ((url) => getJSON(url));
  const payload = await fetchJSON("https://www.workingnomads.com/api/exposed_jobs");
  const rows = asArray<WorkingNomadsJob>(payload);
  const out: OpportunityInput[] = [];

  for (const row of rows) {
    const title = decodeEntities(row.title ?? "").trim();
    if (!title || !isTechRole(title)) continue;

    const url = safeHttpUrl(row.url);
    if (!url) continue;

    const org = decodeEntities(row.company_name ?? "").trim() || null;
    const location = decodeEntities(row.location ?? "").trim() || null;
    const openToPakistan = inferOpenToPakistanFromLocation(location);
    const isIntern = /\bintern(ship)?\b|trainee|apprentice/i.test(title);
    const html = row.description ?? "";
    const details = jobDetails({ title, html });
    const description = buildJobDescription({ html, details, location, isRemote: true });
    const plain = htmlToText(html, 8_000);

    out.push({
      source: "workingnomads",
      external_id: url,
      category: isIntern ? "internships" : "jobs",
      title,
      organization: org,
      description,
      url,
      logo_url: null,
      location,
      is_remote: true,
      is_free: true,
      cost_kind: "free_to_apply",
      open_to_pakistan: openToPakistan,
      deadline_state: "rolling",
      reward: details.salary ?? null,
      tags: extractTags(title, row.category_name ?? "", row.tags ?? "", plain),
      details,
      starts_at: null,
      deadline: null,
      posted_at: safeIso(row.pub_date),
    } satisfies OpportunityInput);
  }

  return out;
}
