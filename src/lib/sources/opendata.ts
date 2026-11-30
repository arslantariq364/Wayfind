import type { OpportunityInput } from "../types";
import { composeDescription, decodeEntities, factDetails } from "../details";
import { extractTags } from "../skills";
import { getJSON } from "./http";
import { asArray, safeIso, type FetchJson } from "./util";

type CkanPackage = {
  id?: string;
  name?: string;
  title?: string;
  notes?: string | null;
  organization?: { title?: string | null } | null;
  metadata_modified?: string | null;
  tags?: Array<{ display_name?: string; name?: string }>;
};

type CkanResponse = {
  success?: boolean;
  result?: { results?: CkanPackage[] };
};

/**
 * Open Data Pakistan official CKAN API (https://opendata.com.pk/api/3/action/package_search).
 * Checked opendata.com.pk/robots.txt on 2026-11-27: Crawl-delay: 10, API returns 200.
 * Makes a single request per sync run with gapMs=10_000 and publishes strictly under `research`.
 */
export async function fetchOpenDataPakistan(opts: { fetchJSON?: FetchJson } = {}): Promise<OpportunityInput[]> {
  const fetchJSON: FetchJson = opts.fetchJSON ?? ((url) => getJSON(url, undefined, 25_000, 10_000));
  const data = (await fetchJSON("https://opendata.com.pk/api/3/action/package_search?rows=25&sort=views_recent+desc")) as CkanResponse;
  const packages = asArray<CkanPackage>(data?.result?.results);
  const out: OpportunityInput[] = [];

  for (const pkg of packages) {
    const slug = (pkg.name ?? "").trim();
    const title = decodeEntities(pkg.title ?? "").trim();
    if (!slug || !title) continue;

    const org = decodeEntities(pkg.organization?.title ?? "").trim() || "Open Data Pakistan";
    const notes = decodeEntities(pkg.notes ?? "").replace(/\s+/g, " ").trim() || `Structured open dataset from ${org} on Open Data Pakistan.`;
    const tagList = asArray<{ display_name?: string; name?: string }>(pkg.tags)
      .map((t) => (t.display_name || t.name || "").toLowerCase().trim())
      .filter(Boolean);

    out.push({
      source: "opendata",
      external_id: pkg.id || slug,
      category: "research",
      title: `Open Data Pakistan: ${title}`,
      organization: org,
      description: composeDescription([
        {
          heading: "Eligibility",
          body: ["Open access research dataset for students, data scientists and researchers in Pakistan and worldwide."],
        },
        {
          heading: "Requirements",
          body: ["Review the dataset license and CSV/JSON schema directly on opendata.com.pk before citing."],
        },
        { heading: "Overview", body: notes.slice(0, 1800) },
      ]),
      url: `https://opendata.com.pk/dataset/${encodeURIComponent(slug)}`,
      logo_url: null,
      location: "Online",
      is_remote: true,
      is_free: true,
      cost_kind: "free_programme",
      open_to_pakistan: "yes",
      deadline_state: "check_source",
      reward: "Free open dataset",
      tags: [...new Set([...extractTags(title, notes, tagList.join(" ")), ...tagList.slice(0, 4), "pakistan", "research", "data science"])],
      details: factDetails(["Free open dataset · Pakistan CKAN portal", `Published by ${org}`], { format: "Online" }),
      starts_at: null,
      deadline: null,
      posted_at: safeIso(pkg.metadata_modified),
    } satisfies OpportunityInput);
  }

  return out;
}
