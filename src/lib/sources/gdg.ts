import type { Category, OpportunityInput } from "../types";
import { composeDescription, eligibilityLinesFrom, factDetails, htmlToText } from "../details";
import { extractTags } from "../skills";
import { isJunkTitle, pakistanPlace, pakistanTags } from "./pakistan";
import type { SeenUrlRecord, SourceFetchOutput } from "./pool";
import { BlockedError, DisallowedError, jsonLd, nextData, politeText, sitemapLocs } from "./polite";
import { discoverSitemapUrls } from "./sitemap";

/*
 * Google Developer Groups in Pakistan: city chapters (GDG Lahore, Kolachi, Islamabad,
 * Peshawar, Cloud Lahore/Islamabad, ...) and GDG on Campus chapters at Pakistani
 * universities (NUST, GIKI, NED, FAST, COMSATS, IBA, UET, Habib, ITU, ...).
 *
 * robots.txt: pages allowed, "/api/" and "/gql/" disallowed, Crawl-delay: 2. So we never
 * call the API: we read the sitemap to find chapters, then the data each server-rendered
 * page already embeds (Next.js __NEXT_DATA__). The polite fetcher enforces the delay.
 *
 * Site rules:
 *  - chapters:  /sitemap-chapters.xml?p=N, slugs ending "-pakistan/" + known city chapters
 *  - upcoming:  chapter page -> props.pageProps.prerenderData.upcomingEvents.results
 *  - details:   event page   -> props.pageProps.customBlockData.eventData (venue, times,
 *               audience type, hidden/completed flags), falling back to schema.org Event JSON-LD
 */

const ORIGIN = "https://gdg.community.dev";
const CITY_CHAPTERS = [
  "gdg-lahore",
  "gdg-kolachi",
  "gdg-islamabad",
  "gdg-peshawar",
  "gdg-cloud-lahore",
  "gdg-cloud-islamabad",
  "gdg-live-pakistan",
];
const MAX_CHAPTERS = 60;
const MAX_SITEMAP_PAGES = 8;
/** Crawl-delay 2 s x ~45 chapter pages is slow; cap chapter discovery and total run so partial events are returned cleanly. */
const CHAPTER_BUDGET_MS = 100_000;
const TOTAL_BUDGET_MS = 160_000;

type TextFetcher = (url: string, opts?: { accept?: string; timeoutMs?: number }) => Promise<string>;
export type GdgOptions = {
  fetchText?: TextFetcher;
  chapterBudgetMs?: number;
  totalBudgetMs?: number;
  cursor?: string | null;
  seenHashes?: ReadonlySet<string>;
  now?: Date;
};

const PK_GDG_CHAPTER_TOKENS =
  /(?:^|-)(pakistan|lahore|karachi|kolachi|islamabad|rawalpindi|peshawar|quetta|multan|faisalabad|sialkot|gujranwala|abbottabad|bahawalpur|hyderabad|topi|giki|nust|lums|comsats|szabist|ned|fast|uet|itu|iba|pieas|bahria|air-university)(?:-|$)/i;

/** Allow only current-month through +3-months GDG event sitemaps. */
export function isUpcomingGdgEventSitemap(url: string, now = new Date()): boolean {
  const m = url.match(/^https:\/\/gdg\.community\.dev\/sitemap-events-(\d{4})-(\d{2})\.xml$/);
  if (!m) return false;
  const ym = Number(m[1]) * 12 + (Number(m[2]) - 1);
  const curYm = now.getUTCFullYear() * 12 + now.getUTCMonth();
  return ym >= curYm && ym <= curYm + 3;
}

/** True when a GDG event detail URL belongs to a Pakistani chapter (rejects false friends like `parnaiba`). */
export function isPakistanGdgEventUrl(url: string): boolean {
  if (!url.startsWith(`${ORIGIN}/events/details/`)) return false;
  const slug = url.slice(`${ORIGIN}/events/details/`.length).replace(/\/+$/, "").toLowerCase();
  const chapterPart = slug.includes("-presents-") ? slug.split("-presents-")[0]! : slug;
  return PK_GDG_CHAPTER_TOKENS.test(chapterPart);
}

function parseGdgCursor(cursor?: string | null): number {
  const m = cursor?.match(/^idx:(\d+)$/);
  const n = m ? Number(m[1]) : 0;
  return Number.isInteger(n) && n >= 0 ? n : 0;
}

function chapterSlugFromEventUrl(url: string): string {
  const slug = url.replace(`${ORIGIN}/events/details/`, "").replace(/\/+$/, "");
  const chapterPart = slug.includes("-presents-") ? slug.split("-presents-")[0]! : slug;
  return chapterPart.replace(/^google-/, "");
}

type ChapterEvent = { title: string; start_date: string; url: string; event_type_title?: string };
type EventData = {
  id: number;
  title: string;
  start_date: string;
  end_date?: string | null;
  chapter_title?: string | null;
  venue_name?: string | null;
  venue_address?: string | null;
  venue_city?: string | null;
  audience_type?: "IN_PERSON" | "VIRTUAL" | "HYBRID" | string | null;
  is_virtual_event?: boolean;
  is_hidden?: boolean;
  completed?: boolean;
  hide_location?: boolean;
  event_type_title?: string | null;
  description?: string | null;
  description_short?: string | null;
  agenda?: string | null;
  total_capacity?: number | null;
  registration_required?: boolean;
  tags?: string[];
  url: string;
};

/** Chapter slugs for Pakistan, discovered from the public chapter sitemap. */
async function pakistanChapters(fetchText: TextFetcher): Promise<string[]> {
  const slugs = new Set(CITY_CHAPTERS);
  try {
    const index = sitemapLocs(await fetchText(`${ORIGIN}/sitemap.xml`, { accept: "application/xml,text/xml" }));
    const chapterMaps = index.filter((u) => u.includes("sitemap-chapters.xml")).slice(0, MAX_SITEMAP_PAGES);
    for (const sm of chapterMaps) {
      for (const loc of sitemapLocs(await fetchText(sm, { accept: "application/xml,text/xml" }))) {
        const slug = loc.replace(ORIGIN, "").replace(/^\/|\/$/g, "");
        if (/^[a-z0-9-]+-pakistan$/.test(slug)) slugs.add(slug);
      }
    }
  } catch (e) {
    // Sitemap unavailable: fall back to the known city chapters rather than failing the source.
    console.warn("gdg: sitemap discovery failed, using city chapters only:", (e as Error).message);
  }
  // City chapters first, then campus chapters starting from a different one each day, so a
  // run that hits the time budget still covers every chapter over consecutive days.
  const campus = [...slugs].filter((s) => !CITY_CHAPTERS.includes(s));
  const day = Math.floor(Date.now() / 86_400_000);
  const k = campus.length ? day % campus.length : 0;
  return [...CITY_CHAPTERS, ...campus.slice(k), ...campus.slice(0, k)].slice(0, MAX_CHAPTERS);
}

/** Organisers sometimes leave placeholders ("tbd", "TBA", "-") in venue fields. */
function real(v: string | null | undefined): string | null {
  const t = (v ?? "").trim();
  return !t || /^(tbd|tba|tbc|to be (announced|decided|confirmed)|n\/?a|none|-+|\.+)$/i.test(t) ? null : t;
}

function categorize(title: string, tags: string[]): Category {
  const t = `${title} ${tags.join(" ")}`.toLowerCase();
  if (/\b(hackathon|hack\s?day|buildathon|ideathon|codathon|datathon|game jam)\b/.test(t)) return "hackathons";
  if (/\b(coding (contest|competition)|programming contest|competition|ctf|capture the flag)\b/.test(t)) return "competitions";
  return "events";
}

/** "Google Developer Groups On Campus NED University ..." -> shorter display name */
function chapterName(title: string | null | undefined, slug: string): string {
  const t = (title ?? "").trim();
  if (t) return t.replace(/^Google Developer Groups On Campus\s+/i, "GDG on Campus ").replace(/^Google Developer Groups\s+/i, "GDG ");
  return slug.replace(/-/g, " ").replace(/\bgdg\b/, "GDG");
}

async function eventDetails(url: string, fetchText: TextFetcher): Promise<EventData | null> {
  const html = await fetchText(url);
  const data = nextData<{ props?: { pageProps?: { customBlockData?: { eventData?: EventData } } } }>(html);
  const ev = data?.props?.pageProps?.customBlockData?.eventData;
  if (ev?.title && ev.start_date) return ev;

  // Fallback: schema.org Event
  const ld = jsonLd(html).find((x) => x["@type"] === "Event");
  if (!ld) return null;
  const loc = ld.location as { name?: string; address?: { addressLocality?: string; streetAddress?: string } } | undefined;
  return {
    id: Number(url.match(/(\d+)\/?$/)?.[1] ?? 0) || 0,
    title: String(ld.name ?? ""),
    start_date: String(ld.startDate ?? ""),
    end_date: (ld.endDate as string) ?? null,
    venue_name: loc?.name ?? null,
    venue_address: loc?.address?.streetAddress ?? null,
    venue_city: loc?.address?.addressLocality ?? null,
    description: typeof ld.description === "string" ? ld.description : null,
    url,
  };
}

type GdgAgenda = {
  empty?: boolean;
  days?: Array<{
    title?: string;
    agenda?: Array<{ time?: string; activity?: string; description?: string }>;
  }>;
};

function parseAgenda(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const data = JSON.parse(raw) as GdgAgenda;
    if (data.empty || !Array.isArray(data.days)) return [];
    const lines: string[] = [];
    for (const day of data.days) {
      for (const item of day.agenda ?? []) {
        const label = [item.time?.trim(), item.activity?.trim()].filter(Boolean).join(" — ");
        if (label) lines.push(label);
        if (lines.length >= 8) return lines;
      }
    }
    return lines;
  } catch {
    return [];
  }
}

export async function fetchGdgPakistanWithCheckpoint(opts: GdgOptions = {}): Promise<SourceFetchOutput> {
  const fetchText: TextFetcher = opts.fetchText ?? politeText;
  const chapterBudgetMs = opts.chapterBudgetMs ?? CHAPTER_BUDGET_MS;
  const totalBudgetMs = opts.totalBudgetMs ?? TOTAL_BUDGET_MS;
  const now = opts.now ?? new Date();
  const startedAt = Date.now();
  const startIdxFallback = parseGdgCursor(opts.cursor);

  const targets: Array<{ url: string; slug: string; titleHint?: string }> = [];
  const seenUrls: SeenUrlRecord[] = [];

  // Primary discovery: monthly event sitemaps (`sitemap-events-YYYY-MM.xml`), robots-allowed with Crawl-delay: 2.
  try {
    const sitemapRes = await discoverSitemapUrls({
      indexUrl: `${ORIGIN}/sitemap.xml`,
      childSitemapFilter: (u) => isUpcomingGdgEventSitemap(u, now),
      urlFilter: isPakistanGdgEventUrl,
      seenHashes: opts.seenHashes,
      fetchText,
      deadlineAt: startedAt + Math.min(chapterBudgetMs, totalBudgetMs),
    });
    for (const u of sitemapRes.urls) {
      targets.push({ url: u, slug: chapterSlugFromEventUrl(u) });
    }
  } catch (e) {
    if (e instanceof BlockedError || (e as Error).name === "BlockedError") throw e;
    console.warn("gdg: event sitemap discovery failed, falling back to chapter crawl:", (e as Error).message);
  }

  // Fallback for chapter-only mocks or when event sitemaps yield 0 unseen URLs on a fresh un-resumed pass.
  if (targets.length === 0 && !opts.cursor && !(opts.seenHashes && opts.seenHashes.size > 0)) {
    const chapters = await pakistanChapters(fetchText);
    const upcoming = new Map<string, { ev: ChapterEvent; slug: string }>();

    for (const [n, slug] of chapters.entries()) {
      if (Date.now() - startedAt >= Math.min(chapterBudgetMs, totalBudgetMs)) {
        console.warn(`gdg: chapter budget reached after ${n}/${chapters.length} chapters; proceeding with discovered events`);
        break;
      }
      let html: string;
      try {
        html = await fetchText(`${ORIGIN}/${slug}/`);
      } catch (e) {
        if ((e as Error).name === "BlockedError") throw e;
        continue;
      }
      const data = nextData<{
        props?: { pageProps?: { prerenderData?: { upcomingEvents?: { results?: ChapterEvent[] } } } };
      }>(html);
      for (const ev of data?.props?.pageProps?.prerenderData?.upcomingEvents?.results ?? []) {
        if (ev?.url && !upcoming.has(ev.url)) upcoming.set(ev.url, { ev, slug });
      }
    }
    for (const { ev, slug } of upcoming.values()) {
      targets.push({ url: ev.url, slug, titleHint: ev.title });
    }
  }

  const startIdx = opts.cursor?.startsWith("url:")
    ? Math.max(0, targets.findIndex((t) => t.url === opts.cursor!.slice(4)))
    : startIdxFallback;

  const out: OpportunityInput[] = [];
  for (let i = startIdx; i < targets.length; i++) {
    const target = targets[i]!;
    const remainingMs = totalBudgetMs - (Date.now() - startedAt);
    if (remainingMs <= 0) {
      console.warn(`gdg: total time budget reached; returning ${out.length} checkpointed events`);
      return { items: out, nextCursor: `url:${target.url}`, partial: true, seenUrls };
    }
    if (target.titleHint && isJunkTitle(target.titleHint)) continue;
    let ev: EventData | null;
    try {
      ev = await eventDetails(target.url, (u, o) => fetchText(u, { ...o, timeoutMs: Math.min(25_000, remainingMs) }));
    } catch (e) {
      if (e instanceof DisallowedError || (e as Error).name === "DisallowedError") {
        seenUrls.push({ url: target.url, status: "disallowed" });
        continue;
      }
      if (e instanceof BlockedError || (e as Error).name === "BlockedError") {
        seenUrls.push({ url: target.url, status: "blocked" });
        throw e;
      }
      seenUrls.push({ url: target.url, status: "error" });
      continue;
    }
    if (!ev || ev.is_hidden || ev.completed) {
      seenUrls.push({ url: target.url, status: "past_or_irrelevant" });
      continue;
    }

    const start = new Date(ev.start_date);
    if (isNaN(+start) || start.getTime() < now.getTime()) {
      seenUrls.push({ url: target.url, status: "past_or_irrelevant" });
      continue;
    }
    seenUrls.push({ url: target.url, status: "ok" });
    const end = ev.end_date ? new Date(ev.end_date) : null;

    const virtual = ev.audience_type ? ev.audience_type === "VIRTUAL" : Boolean(ev.is_virtual_event);
    const hybrid = ev.audience_type === "HYBRID";
    const rawCity = ev.hide_location ? null : real(ev.venue_city);
    const known = rawCity ? pakistanPlace(rawCity) : null;
    const city = known && known !== "Pakistan" ? known : rawCity;
    const place = pakistanPlace(city, ev.chapter_title, target.slug.replace(/-/g, " ")) ?? "Pakistan";
    const venue = ev.hide_location ? null : [real(ev.venue_name), real(ev.venue_address)].filter(Boolean).join(", ") || null;
    const location = virtual
      ? "Online"
      : [venue, city ?? (place !== "Pakistan" ? place : null), "Pakistan"].filter(Boolean).join(", ");

    const tags = ev.tags ?? [];
    const category = categorize(ev.title, tags);
    const organizer = chapterName(ev.chapter_title, target.slug);
    const mode = virtual ? "Online" : hybrid ? "Hybrid" : "In-person";
    const when = start.toLocaleString("en-GB", { timeZone: "Asia/Karachi", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
    const isCampus = target.slug.includes("on-campus");
    const regNote = /paid|ticket/i.test(ev.event_type_title ?? "")
      ? "Ticketed"
      : /external/i.test(ev.event_type_title ?? "")
        ? "External registration (see organiser's site)"
        : "Free registration";
    const cleanBody = htmlToText(ev.description, 2200) || (ev.description_short?.trim() ?? "");
    const eligFromBody = eligibilityLinesFrom(ev.description, 4);
    const agendaLines = parseAgenda(ev.agenda);
    const eventInfoLines = [
      `Format: ${mode} · ${regNote}${ev.total_capacity ? ` · Capacity: ${ev.total_capacity}` : ""}`,
      `Host: ${organizer}${isCampus ? " (University campus chapter)" : ""}`,
      venue ? `Venue: ${venue}` : virtual ? "Online event (join link provided after RSVP)" : null,
      `Schedule: ${when} PKT`,
      ...eligFromBody,
    ].filter((x): x is string => !!x);

    const summaryLine = `${mode} ${category === "hackathons" ? "hackathon" : category === "competitions" ? "competition" : "event"} by ${organizer}${venue ? ` at ${venue}` : ""}, ${when} PKT.`;

    out.push({
      source: "gdg",
      external_id: String(ev.id || target.url),
      category,
      title: ev.title.trim(),
      organization: organizer,
      description: composeDescription(
        [
          { heading: "Eligibility & Event Details", body: eventInfoLines },
          { heading: "About", body: cleanBody || summaryLine },
          { heading: "Agenda", body: agendaLines },
        ],
        4000,
      ),
      url: ev.url || target.url,
      logo_url: null,
      location,
      is_remote: virtual,
      is_free: !/paid|ticket/i.test(ev.event_type_title ?? ""),
      reward: null,
      tags: [
        ...new Set([
          ...extractTags(ev.title, tags.join(" "), cleanBody.slice(0, 1200)),
          ...tags.map((t) => t.toLowerCase()),
          "gdg",
          ...(isCampus ? ["university", "gdg on campus"] : []),
          ...(virtual ? ["pakistan"] : pakistanTags(place)),
        ]),
      ],
      details: factDetails(
        [
          `${mode} ${category === "hackathons" ? "hackathon" : category === "competitions" ? "competition" : "event"} · ${
            /paid|ticket/i.test(ev.event_type_title ?? "") ? "ticketed" : /external/i.test(ev.event_type_title ?? "") ? "register on the organiser's site" : "free registration"
          }`,
          `By ${organizer}`,
          venue ? `Venue: ${venue}` : virtual ? "Join online (link on the event page)" : null,
          tags.length ? `Topics: ${tags.slice(0, 3).join(", ")}` : null,
        ],
        { format: mode },
      ),
      starts_at: start.toISOString(),
      ends_at: end && !isNaN(+end) && end > start ? end.toISOString() : null,
      deadline: start.toISOString(),
      posted_at: null,
    });
  }
  return { items: out, nextCursor: null, partial: false, seenUrls };
}

export async function fetchGdgPakistan(opts: GdgOptions = {}): Promise<OpportunityInput[]> {
  const res = await fetchGdgPakistanWithCheckpoint(opts);
  return res.items;
}
