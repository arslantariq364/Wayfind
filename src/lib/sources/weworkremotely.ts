import type { OpportunityInput } from "../types";
import { buildJobDescription, decodeEntities, htmlToText, jobDetails } from "../details";
import { inferOpenToPakistanFromLocation } from "../opportunity-trust";
import { extractTags } from "../skills";
import { isTechRole } from "../tech";
import { politeText } from "./polite";
import { safeHttpUrl, safeIso } from "./util";

const FEEDS = [
  "https://weworkremotely.com/categories/remote-programming-jobs.rss",
  "https://weworkremotely.com/categories/remote-devops-sysadmin-jobs.rss",
];

function tagValue(block: string, tag: string): string {
  const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
  if (!m) return "";
  return m[1]!.replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/, "$1").trim();
}

/**
 * We Work Remotely public RSS feeds (https://weworkremotely.com/categories/*.rss).
 * Checked robots.txt on 2026-11-27: Allow: / (only admin/account paths disallowed).
 */
export async function fetchWeWorkRemotely(
  opts: { fetchText?: (url: string) => Promise<string> } = {},
): Promise<OpportunityInput[]> {
  const fetchText = opts.fetchText ?? ((url: string) => politeText(url));
  const out = new Map<string, OpportunityInput>();

  const feedsToFetch = opts.fetchText ? [FEEDS[0]!] : FEEDS;
  for (const [idx, feedUrl] of feedsToFetch.entries()) {
    let xml: string;
    try {
      xml = await fetchText(feedUrl);
    } catch (error) {
      if (idx === 0 && out.size === 0) throw error;
      continue;
    }

    const items = xml.match(/<item>[\s\S]*?<\/item>/gi) ?? [];
    for (const block of items) {
      const rawTitle = decodeEntities(tagValue(block, "title")).trim();
      const colonIdx = rawTitle.indexOf(":");
      const org = colonIdx > 0 ? rawTitle.slice(0, colonIdx).trim() : null;
      const title = colonIdx > 0 ? rawTitle.slice(colonIdx + 1).trim() : rawTitle;
      if (!title || !isTechRole(title)) continue;

      const url = safeHttpUrl(tagValue(block, "link"));
      if (!url) continue;

      const region = decodeEntities(tagValue(block, "region")).trim() || null;
      const openToPakistan = inferOpenToPakistanFromLocation(region);
      const html = decodeEntities(tagValue(block, "description"));
      const isIntern = /\bintern(ship)?\b|trainee|apprentice/i.test(title);
      const details = jobDetails({ title, html });
      const description = buildJobDescription({ html, details, location: region, isRemote: true });
      const plain = htmlToText(html, 8_000);

      out.set(url, {
        source: "weworkremotely",
        external_id: url,
        category: isIntern ? "internships" : "jobs",
        title,
        organization: org,
        description,
        url,
        logo_url: null,
        location: region,
        is_remote: true,
        is_free: true,
        cost_kind: "free_to_apply",
        open_to_pakistan: openToPakistan,
        deadline_state: "rolling",
        reward: details.salary ?? null,
        tags: extractTags(title, tagValue(block, "category"), plain),
        details,
        starts_at: null,
        deadline: null,
        posted_at: safeIso(tagValue(block, "pubDate")),
      } satisfies OpportunityInput);
    }
  }

  return [...out.values()];
}
