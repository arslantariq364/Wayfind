import type { OpportunityInput } from "../types";
import { composeDescription, factDetails, htmlToText } from "../details";
import { extractTags } from "../skills";
import { isJunkTitle, pakistanPlace, pakistanTags } from "./pakistan";
import type { SeenUrlRecord, SourceFetchOutput } from "./pool";
import { BlockedError, DisallowedError, nextData, politeText } from "./polite";
import { discoverSitemapUrls } from "./sitemap";

type CncfEventData = {
  id?: number;
  title?: string;
  start_date?: string;
  end_date?: string | null;
  url?: string;
  chapter_title?: string;
  venue_city?: string | null;
  venue_name?: string | null;
  audience_type?: string | null;
  description?: string | null;
  description_short?: string | null;
  event_type_title?: string | null;
  tags?: string[] | null;
  hidden?: boolean;
  completed?: boolean;
};

type TextFetcher = (url: string, opts?: { accept?: string; timeoutMs?: number }) => Promise<string>;

const ORIGIN = "https://community.cncf.io";
const TOTAL_BUDGET_MS = 90_000;
const MAX_CNCF_URLS = 25;

const CNCF_PK_OR_ONLINE_RE =
  /(pakistan|lahore|karachi|islamabad|rawalpindi|peshawar|quetta|multan|faisalabad|cncf-online-programs|virtual-project-events)/i;

function isUpcomingCncfSitemap(url: string, now = new Date()): boolean {
  const m = url.match(/\/sitemap-events-(\d{4})-(\d{2})\.xml$/);
  if (!m) return false;
  const ym = Number(m[1]) * 12 + (Number(m[2]) - 1);
  const curYm = now.getUTCFullYear() * 12 + now.getUTCMonth();
  return ym >= curYm && ym <= curYm + 3;
}

/**
 * CNCF Community Groups (https://community.cncf.io/sitemap.xml).
 * Checked robots.txt on 2026-11-27: /sitemap.xml, /sitemap-events-*.xml, and /events/details/*
 * are allowed with Crawl-delay: 2; /api/ and /gql/ are disallowed and never called.
 */
export async function fetchCncfEvents(
  opts: {
    fetchText?: TextFetcher;
    seenHashes?: ReadonlySet<string>;
    cursor?: string | null;
    totalBudgetMs?: number;
    now?: Date;
  } = {},
): Promise<OpportunityInput[]> {
  const res = await fetchCncfWithCheckpoint(opts);
  return res.items;
}

export async function fetchCncfWithCheckpoint(
  opts: {
    fetchText?: TextFetcher;
    seenHashes?: ReadonlySet<string>;
    cursor?: string | null;
    totalBudgetMs?: number;
    now?: Date;
  } = {},
): Promise<SourceFetchOutput> {
  const fetchText: TextFetcher = opts.fetchText ?? politeText;
  const totalBudgetMs = opts.totalBudgetMs ?? TOTAL_BUDGET_MS;
  const now = opts.now ?? new Date();
  const startedAt = Date.now();
  const seenUrls: SeenUrlRecord[] = [];

  let targets: string[] = [];
  try {
    const res = await discoverSitemapUrls({
      indexUrl: `${ORIGIN}/sitemap.xml`,
      childSitemapFilter: (u) => isUpcomingCncfSitemap(u, now),
      urlFilter: (u) => u.includes("/events/details/") && CNCF_PK_OR_ONLINE_RE.test(u),
      seenHashes: opts.seenHashes,
      fetchText,
      deadlineAt: startedAt + Math.min(45_000, totalBudgetMs),
      maxUrls: MAX_CNCF_URLS,
    });
    targets = res.urls;
  } catch (e) {
    if (e instanceof BlockedError || (e as Error).name === "BlockedError") throw e;
    console.warn("cncf: sitemap discovery failed:", (e as Error).message);
    return { items: [], nextCursor: null, partial: false, seenUrls };
  }

  const startIdx = opts.cursor?.startsWith("url:")
    ? Math.max(0, targets.indexOf(opts.cursor.slice(4)))
    : 0;

  const out: OpportunityInput[] = [];
  for (let i = startIdx; i < targets.length; i++) {
    const targetUrl = targets[i]!;
    const remainingMs = totalBudgetMs - (Date.now() - startedAt);
    if (remainingMs <= 0) {
      return { items: out, nextCursor: `url:${targetUrl}`, partial: true, seenUrls };
    }

    let html: string;
    try {
      html = await fetchText(targetUrl, { timeoutMs: Math.min(20_000, remainingMs) });
    } catch (e) {
      if (e instanceof DisallowedError || (e as Error).name === "DisallowedError") {
        seenUrls.push({ url: targetUrl, status: "disallowed" });
        continue;
      }
      if (e instanceof BlockedError || (e as Error).name === "BlockedError") {
        seenUrls.push({ url: targetUrl, status: "blocked" });
        continue;
      }
      seenUrls.push({ url: targetUrl, status: "error" });
      continue;
    }

    const page = nextData<{ props?: { pageProps?: { customBlockData?: { eventData?: CncfEventData } } } }>(html);
    const ev = page?.props?.pageProps?.customBlockData?.eventData;
    if (!ev?.title || !ev.start_date || ev.hidden || ev.completed || isJunkTitle(ev.title)) {
      seenUrls.push({ url: targetUrl, status: "past_or_irrelevant" });
      continue;
    }

    const start = new Date(ev.start_date);
    if (isNaN(+start) || start.getTime() < now.getTime()) {
      seenUrls.push({ url: targetUrl, status: "past_or_irrelevant" });
      continue;
    }
    const end = ev.end_date ? new Date(ev.end_date) : null;
    const isVirtual = ev.audience_type === "VIRTUAL" || !ev.venue_city?.trim();
    const pkCity = !isVirtual ? pakistanPlace(ev.venue_city, ev.chapter_title) : null;
    if (!isVirtual && !pkCity) {
      seenUrls.push({ url: targetUrl, status: "past_or_irrelevant" });
      continue;
    }

    const mode = isVirtual ? "Online" : "In-person";
    const location = isVirtual ? "Online" : pkCity === "Pakistan" ? "Pakistan" : `${pkCity}, Pakistan`;
    const organizer = ev.chapter_title?.trim() || "CNCF Community";
    const isPaid = /paid|ticket/i.test(ev.event_type_title ?? "");
    const cleanBody = htmlToText(ev.description, 2000) || (ev.description_short?.trim() ?? "");
    const tags = (ev.tags ?? []).map((t) => String(t).toLowerCase()).filter(Boolean);

    seenUrls.push({ url: targetUrl, status: "ok" });
    out.push({
      source: "cncf",
      external_id: String(ev.id || targetUrl),
      category: "events",
      title: ev.title.trim(),
      organization: organizer,
      description: composeDescription([
        {
          heading: "Eligibility & Event Details",
          body: [
            `Format: ${mode} · ${isPaid ? "Ticketed" : "Free registration"}`,
            `Host: ${organizer}`,
            ev.venue_name ? `Venue: ${ev.venue_name}` : isVirtual ? "Online event open worldwide (including Pakistan)" : null,
          ].filter((x): x is string => Boolean(x)),
        },
        { heading: "About", body: cleanBody || `${mode} cloud-native event by ${organizer}.` },
      ]),
      url: ev.url || targetUrl,
      logo_url: null,
      location,
      is_remote: isVirtual,
      is_free: !isPaid,
      cost_kind: isPaid ? "paid" : "free_programme",
      open_to_pakistan: "yes",
      deadline_state: "dated",
      reward: null,
      tags: [
        ...new Set([
          ...extractTags(ev.title, tags.join(" "), cleanBody),
          ...tags,
          "cloud",
          "kubernetes",
          ...(pkCity ? pakistanTags(pkCity) : ["pakistan"]),
        ]),
      ],
      details: factDetails([`${mode} event`, `By ${organizer}`], { format: mode }),
      starts_at: start.toISOString(),
      ends_at: end && !isNaN(+end) && end > start ? end.toISOString() : null,
      deadline: start.toISOString(),
      posted_at: null,
    } satisfies OpportunityInput);
  }

  return { items: out, nextCursor: null, partial: false, seenUrls };
}
