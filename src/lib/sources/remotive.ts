import type { OpportunityInput } from "../types";
import { extractTags } from "../skills";
import { buildJobDescription, decodeEntities, htmlToText, jobDetails } from "../details";
import { isTechRole } from "../tech";
import { asArray, safeHttpUrl, safeIso, type FetchJson } from "./util";
import { getJSON } from "./http";

type RemotiveJob = {
  id: number;
  url: string;
  title: string;
  company_name: string;
  company_logo?: string;
  category: string;
  tags: string[];
  job_type: string;
  publication_date: string;
  candidate_required_location: string;
  salary: string;
  description: string;
};

/** Remotive public API — remote jobs. Jobs link back to remotive.com as required by their terms. */
export async function fetchRemotive(opts: { fetchJSON?: FetchJson } = {}): Promise<OpportunityInput[]> {
  const fetchJSON: FetchJson = opts.fetchJSON ?? ((url) => getJSON(url));
  const data = (await fetchJSON("https://remotive.com/api/remote-jobs?limit=300")) as { jobs?: RemotiveJob[] };
  const techJobs = asArray<RemotiveJob>(data?.jobs).filter((j) => isTechRole(j.title));
  const out: OpportunityInput[] = [];
  for (const j of techJobs) {
    const title = decodeEntities(j.title ?? "").trim();
    const org = decodeEntities(j.company_name ?? "").trim();
    const url = safeHttpUrl(j.url);
    // One malformed record must not lose the whole source.
    if (!title || !url) continue;
    const isIntern = /intern(ship)?\b|trainee|apprentice/i.test(title) || j.job_type === "internship";
    // Company jobs are jobs even when the title says "Research"; see arbeitnow.ts.
    const location = j.candidate_required_location || "Remote";
    const details = jobDetails({ title, html: j.description, types: [j.job_type], salary: j.salary });
    const fullPlain = htmlToText(j.description, 12_000);
    const description = buildJobDescription({ html: j.description, details, location, isRemote: true });
    out.push({
      source: "remotive",
      external_id: String(j.id),
      category: isIntern ? "internships" : "jobs",
      title,
      organization: org,
      description,
      url,
      logo_url: j.company_logo ?? null,
      location,
      is_remote: true,
      is_free: true,
      cost_kind: "free_to_apply",
      deadline_state: "rolling",
      reward: j.salary || details.salary || null,
      tags: [...new Set([...extractTags(title, j.category, asArray<string>(j.tags).join(" "), fullPlain), ...(j.job_type ? [j.job_type.replace("_", " ")] : [])])],
      starts_at: null,
      deadline: null,
      posted_at: safeIso(j.publication_date),
      details,
    } satisfies OpportunityInput);
  }
  return out;
}
