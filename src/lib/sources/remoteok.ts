import type { OpportunityInput } from "../types";
import { buildJobDescription, decodeEntities, htmlToText, jobDetails } from "../details";
import { inferOpenToPakistanFromLocation } from "../opportunity-trust";
import { extractTags } from "../skills";
import { isTechRole } from "../tech";
import { politeJSON } from "./polite";
import { asArray, safeHttpUrl, safeIso, type FetchJson } from "./util";

type RemoteOkJob = {
  id?: string | number;
  slug?: string;
  epoch?: number | string;
  date?: string;
  company?: string;
  company_logo?: string;
  logo?: string;
  position?: string;
  tags?: string[];
  description?: string;
  location?: string;
  url?: string;
  salary_min?: number | null;
  salary_max?: number | null;
  legal?: string;
};

function formatRemoteOkSalary(min?: number | null, max?: number | null): string | null {
  const lo = typeof min === "number" && min > 0 ? min : null;
  const hi = typeof max === "number" && max > 0 ? max : null;
  if (!lo && !hi) return null;
  if (lo && hi && hi !== lo) {
    return `$${lo.toLocaleString("en-US")}–$${hi.toLocaleString("en-US")} USD/year`;
  }
  const amount = (lo ?? hi)!;
  return `$${amount.toLocaleString("en-US")} USD/year`;
}

/**
 * Remote OK public JSON API (https://remoteok.com/api).
 * Checked robots.txt and API terms on 2026-11-27: robots allows /api for WayfindBot,
 * and ToS requires keeping link attribution directly to remoteok.com (`j.url`).
 */
export async function fetchRemoteOk(opts: { fetchJSON?: FetchJson } = {}): Promise<OpportunityInput[]> {
  const fetchJSON: FetchJson = opts.fetchJSON ?? ((url) => politeJSON(url, { robots: true }));
  const payload = await fetchJSON("https://remoteok.com/api");
  const rows = asArray<RemoteOkJob>(payload);
  const out: OpportunityInput[] = [];

  for (const row of rows) {
    // Element [0] on Remote OK is legal/metadata without `id` or `position`.
    if (!row || typeof row !== "object" || !row.position || row.id == null) continue;

    const title = decodeEntities(String(row.position)).trim();
    if (!title || !isTechRole(title)) continue;

    // Preserve Remote OK's own URL (followed attribution) rather than overwriting with apply_url.
    const url = safeHttpUrl(row.url);
    if (!url) continue;

    const org = decodeEntities(row.company ?? "").trim() || null;
    const rawLocation = decodeEntities(row.location ?? "").trim();
    const location = rawLocation || null;
    const openToPakistan = inferOpenToPakistanFromLocation(location);
    const isIntern = /\bintern(ship)?\b|trainee|apprentice/i.test(title);
    const salary = formatRemoteOkSalary(row.salary_min, row.salary_max);
    const html = row.description ?? "";
    const details = jobDetails({ title, html, salary: salary ?? undefined });
    const description = buildJobDescription({ html, details, location, isRemote: true });
    const plain = htmlToText(html, 8_000);
    const epochMs =
      typeof row.epoch === "number"
        ? row.epoch * 1000
        : typeof row.epoch === "string" && /^\d+$/.test(row.epoch.trim())
          ? Number(row.epoch.trim()) * 1000
          : row.date;

    out.push({
      source: "remoteok",
      external_id: String(row.id),
      category: isIntern ? "internships" : "jobs",
      title,
      organization: org,
      description,
      url,
      logo_url: safeHttpUrl(row.company_logo ?? row.logo),
      location,
      is_remote: true,
      is_free: true,
      cost_kind: "free_to_apply",
      open_to_pakistan: openToPakistan,
      deadline_state: "rolling",
      reward: salary ?? details.salary ?? null,
      tags: extractTags(title, asArray<string>(row.tags).join(" "), plain),
      details,
      starts_at: null,
      deadline: null,
      posted_at: safeIso(epochMs),
    } satisfies OpportunityInput);
  }

  return out;
}
