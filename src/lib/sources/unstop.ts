import type { Category, OpportunityInput } from "../types";
import { composeDescription, factDetails, htmlToText, sectionBullets } from "../details";
import { isTechTopic } from "../tech";
import { extractTags } from "../skills";
import { stripHtml } from "../utils";
import { isJunkTitle, pakistanPlace, pakistanTags } from "./pakistan";
import { asArray, defaultFetchJson, pastBudget, safeDate, safeHttpUrl, type FetchJson } from "./util";

/*
 * Unstop public search API. robots.txt explicitly allows "/api/public/*" (and blocks the
 * rest of /api/). Almost every listing is India-only, so the filter is strict:
 *   - physically in Pakistan (country on the listing), or
 *   - online AND one sentence of the listing states eligibility in geographic terms
 *     ("Who can join: students worldwide", "open to anyone from any country"), AND nothing
 *     restricts it to India ("across India", "Indian students", "national hackathon", ...)
 * "Open to all" alone is not enough: on Unstop it usually means all years or all streams
 * ("open to all college students across 1st year, 2nd year"), not all countries. Sentences
 * that only describe participants ("founders worldwide") do not count either.
 * Anything else is dropped: "verified or not shown".
 */

type UnstopItem = {
  id: number;
  title: string;
  seo_url: string;
  type: string;
  subtype: string;
  region: "online" | "offline" | "hybrid" | string;
  end_date: string | null;
  details: string | null;
  isPaid: boolean;
  organisation?: { name?: string } | null;
  filters?: Array<{ name?: string; type?: string }> | null;
  required_skills?: Array<{ skill?: string; skill_name?: string }> | null;
  prizes?: Array<{ cash?: number; currencyCode?: string; rank?: string }> | null;
  regnRequirements?: {
    start_regn_dt?: string;
    end_regn_dt?: string;
    min_team_size?: number;
    max_team_size?: number;
    eligibility?: string | null;
  } | null;
  address_with_country_logo?: { city?: string; state?: string; address?: string; country?: { name?: string } | null } | null;
};
type Page = { data: { data: UnstopItem[]; total: number; last_page: number } };

const API = "https://unstop.com/api/public/opportunity/search-result";

/** Geographic reach words... */
const GEO = /\b(worldwide|world-wide|any country|all countries|any nationality|all nationalities|from anywhere|around the world|all over the world|internationally|globally|international (participants|students|applicants)|pakistan)\b/i;
/** ...that only count inside a sentence about who may take part. */
const ELIGIBILITY = /\b(eligib\w*|who can (join|participate|apply|register|enter)|open to|open worldwide|open globally|open internationally|anyone|participants (must|can|may)|students (from|in|of)|can (join|participate|apply|register))\b/i;
const INDIA_ONLY =
  /\b(across india|pan[- ]india|all over india|indian (students|citizens|nationals|colleges|institut\w*|universit\w*|residents)|india only|only (for )?india|students (from|in|of) india|residents of india|national (level )?(hackathon|competition|challenge)|aicte|state level)\b/i;
const NOT_A_CODING_CONTEST = /\b(quiz|no[- ]coding|case study|essay|debate|business plan)\b/i;
const CODING = /\b(coding|programming|hackathon|algorithm|dsa|cp|competitive programming|ctf|capture the flag|developer|software|machine learning|ai)\b/i;

function skillsOf(i: UnstopItem): string[] {
  return (i.required_skills ?? []).map((s) => (s.skill ?? s.skill_name ?? "").toLowerCase()).filter(Boolean);
}

function eligiblePlace(i: UnstopItem): string | null | false {
  const a = i.address_with_country_logo;
  const country = a?.country?.name ?? null;
  if (country && /pakistan/i.test(country)) return pakistanPlace(a?.city, a?.address, "Pakistan") ?? "Pakistan";
  if (i.region !== "online") return false; // physical/hybrid events outside Pakistan
  const text = `${i.title} ${stripHtml(i.details, 20_000)}`;
  if (INDIA_ONLY.test(text) || /\bindia\b/i.test(i.title)) return false;
  return statesWorldwideEligibility(i.details ?? "") ? null : false; // null = online, open to all
}

/**
 * True when one sentence says who may take part in geographic terms. List items, paragraphs
 * and line breaks are split before stripping HTML (otherwise a bullet list becomes one huge
 * "sentence"), and the eligibility cue must sit close to the geographic word.
 */
export function statesWorldwideEligibility(html: string): boolean {
  const blocks = html
    .replace(/<\/(p|li|h[1-6]|div|tr|td)>|<br\s*\/?>/gi, "\n")
    .split("\n")
    .map((b) => stripHtml(b, 2_000))
    .filter(Boolean);
  for (const [n, block] of blocks.entries()) {
    // A short preceding block is usually a label for this one ("Who Can Join:" / "Students worldwide").
    const label = n > 0 && blocks[n - 1]!.length < 80 ? `${blocks[n - 1]} ` : "";
    for (const sentence of block.split(/(?<=[.!?])\s+/)) {
      const ctx = `${label}${sentence}`;
      for (const m of ctx.matchAll(new RegExp(GEO.source, "gi"))) {
        const at = m.index ?? 0;
        if (ELIGIBILITY.test(ctx.slice(Math.max(0, at - 100), at + m[0].length + 60))) return true;
      }
    }
  }
  return false;
}

function prizeText(i: UnstopItem): string | null {
  const cash = (i.prizes ?? []).reduce((sum, p) => sum + (p.cash ?? 0), 0);
  const cur = i.prizes?.find((p) => p.currencyCode)?.currencyCode ?? "";
  return cash > 0 ? `${cur} ${cash.toLocaleString("en-US")} in prizes`.trim() : null;
}

type UnstopEligJson = {
  sector?: string[];
  studentPassoutYearsSelected?: string[];
  experience?: string[];
  minMarks?: { high_school_perc?: number; high_school_cgpa?: number };
};

/** Extract structured eligibility audience & rules from Unstop's filters, regnRequirements.eligibility JSON and details HTML. */
function unstopEligibility(i: UnstopItem, place: string | null, teamText: string | null): { lines: string[]; cardLine: string | null } {
  const lines: string[] = [];
  lines.push(place ? `Location: In-person in ${place === "Pakistan" ? "Pakistan" : `${place}, Pakistan`}` : "Location: Online, open to participants worldwide");
  if (teamText) lines.push(`Team size: ${teamText}`);
  lines.push(i.isPaid ? "Registration: Paid registration fee" : "Registration: Free to register");

  const filterNames = [
    ...new Set(
      (i.filters ?? [])
        .filter((f) => f.type === "eligible" && f.name)
        .map((f) => f.name!.trim())
        .filter(Boolean),
    ),
  ];
  const specificFilters = filterNames.filter((n) => !/^all$/i.test(n));
  if (specificFilters.length) lines.push(`Eligible groups: ${specificFilters.join(", ")}`);
  else if (filterNames.length) lines.push("Eligible groups: Open to all participant categories (students & professionals)");

  if (i.regnRequirements?.eligibility) {
    try {
      const parsed = JSON.parse(i.regnRequirements.eligibility) as UnstopEligJson;
      const sectors = (parsed.sector ?? []).filter(Boolean);
      if (sectors.length && !specificFilters.length) lines.push(`Audience: ${sectors.join(", ")}`);
      const years = (parsed.studentPassoutYearsSelected ?? []).filter((y) => y && y.toLowerCase() !== "all");
      if (years.length) lines.push(`Graduation years: ${years.join(", ")}`);
      const exp = (parsed.experience ?? []).filter((e) => e && e.toLowerCase() !== "all");
      if (exp.length) lines.push(`Experience: ${exp.join(", ")}`);
      if (parsed.minMarks?.high_school_perc) lines.push(`Minimum marks: ${parsed.minMarks.high_school_perc}%`);
      else if (parsed.minMarks?.high_school_cgpa) lines.push(`Minimum CGPA: ${parsed.minMarks.high_school_cgpa}`);
    } catch {
      // ignore malformed JSON
    }
  }

  const htmlElig = sectionBullets(i.details, /eligib|who can (participate|apply|join)|participation criteria/i, 5);
  for (const b of htmlElig) lines.push(b);

  const cardLine = htmlElig[0]
    ? `Eligibility: ${htmlElig[0]}`
    : specificFilters.length
      ? `Eligibility: ${specificFilters.slice(0, 3).join(", ")}`
      : null;
  return { lines, cardLine };
}

/** One source may not consume the whole serverless route; partial results beat none. */
const DEFAULT_SOURCE_BUDGET_MS = 150_000;

async function pull(
  kind: "hackathons" | "competitions",
  maxPages: number,
  category: Category,
  seen: Set<string>,
  opts: { fetchJSON?: FetchJson; budgetMs?: number } = {},
): Promise<OpportunityInput[]> {
  const fetchJSON = opts.fetchJSON ?? defaultFetchJson;
  const budgetMs = opts.budgetMs ?? DEFAULT_SOURCE_BUDGET_MS;
  const startedAt = Date.now();
  const out: OpportunityInput[] = [];
  for (let page = 1; page <= maxPages; page++) {
    if (pastBudget(startedAt, budgetMs)) break;
    let res: Page;
    try {
      res = (await fetchJSON(`${API}?opportunity=${kind}&page=${page}&per_page=15&oppstatus=open`)) as Page;
    } catch (e) {
      if (page === 1) throw e;
      console.warn(`unstop: page ${page} failed for ${kind}; keeping ${out.length} results`);
      break;
    }
    const items = asArray<UnstopItem>(res?.data?.data);
    for (const i of items) {
      // The competitions feed repeats many hackathons; keep each listing once.
      if (seen.has(String(i.id)) || isJunkTitle(i.title)) continue;
      const skills = skillsOf(i);
      if (NOT_A_CODING_CONTEST.test(i.title) || /\/quiz\//.test(i.seo_url)) continue;
      if (kind === "competitions" && i.subtype !== "online_coding_challenge" && !CODING.test(`${i.title} ${skills.join(" ")}`)) continue;
      // Wayfind lists tech opportunities only: Unstop also calls business-case and design
      // contests "hackathons"; keep those whose title or skills are about tech.
      if (kind === "hackathons" && !isTechTopic(i.title, skills.join(" "))) continue;

      const place = eligiblePlace(i);
      if (place === false) continue;
      const deadlineDate = safeDate(i.regnRequirements?.end_regn_dt ?? i.end_date);
      if (!deadlineDate || deadlineDate.getTime() < Date.now()) continue;
      const deadline = deadlineDate.toISOString();
      if (!safeHttpUrl(i.seo_url)) continue;

      const team = i.regnRequirements;
      const teamText =
        team?.min_team_size && team.max_team_size
          ? team.min_team_size === team.max_team_size
            ? `${team.min_team_size} per team`
            : `teams of ${team.min_team_size}–${team.max_team_size}`
          : null;
      const org = i.organisation?.name?.trim() || "Unstop";
      const { lines: eligLines, cardLine: eligCard } = unstopEligibility(i, place, teamText);
      const reqRules = sectionBullets(
        i.details,
        /rule|guideline|require|submission|format|round|stage|deliverable|problem statement|judg/i,
        6,
      );
      const cleanDetails = htmlToText(i.details, 2600);
      const summaryLine = [
        `${place ? "In-person in Pakistan" : "Online, open to participants worldwide"} · hosted on Unstop by ${org}${teamText ? ` · ${teamText}` : ""}${i.isPaid ? " · registration fee" : " · free to register"}.`,
        prizeText(i) ? `Prizes: ${prizeText(i)}.` : "",
        skills.length ? `Skills: ${skills.slice(0, 8).join(", ")}.` : "",
      ]
        .filter(Boolean)
        .join(" ");

      seen.add(String(i.id));
      out.push({
        source: "unstop",
        external_id: String(i.id),
        category,
        title: i.title.trim(),
        organization: org,
        description: composeDescription(
          [
            { heading: "Eligibility", body: eligLines },
            { heading: "Requirements & Rules", body: reqRules },
            { heading: "Overview", body: [summaryLine, cleanDetails].filter(Boolean).join("\n\n") },
          ],
          4500,
        ),
        url: i.seo_url,
        logo_url: null,
        location: place ? `${place === "Pakistan" ? "" : `${place}, `}Pakistan` : "Online",
        is_remote: !place,
        is_free: !i.isPaid,
        reward: prizeText(i),
        tags: [...new Set([...extractTags(i.title, skills.join(" "), cleanDetails.slice(0, 1200)), ...skills, ...(place ? pakistanTags(place) : ["open worldwide"])])],
        details: factDetails(
          [
            `${place ? `In-person · ${place === "Pakistan" ? "Pakistan" : `${place}, Pakistan`}` : "Online · open worldwide"}${teamText ? ` · ${teamText}` : ""}`,
            eligCard,
            prizeText(i) ?? "Prize not stated",
            i.isPaid ? "Registration fee" : "Free to register",
            skills.length ? `Skills: ${skills.slice(0, 3).join(", ")}` : null,
          ],
          { format: place ? "In-person" : "Online", eligibility: eligCard ?? undefined },
        ),
        // The API gives registration open/close, not the event start; never guess one.
        starts_at: null,
        deadline,
        posted_at: null,
      });
    }
    if (page >= (res?.data?.last_page ?? 1)) break;
  }
  return out;
}

export async function fetchUnstop(opts: { fetchJSON?: FetchJson; budgetMs?: number } = {}): Promise<OpportunityInput[]> {
  const seen = new Set<string>();
  const hackathons = await pull("hackathons", 15, "hackathons", seen, opts);
  const contests = await pull("competitions", 20, "competitions", seen, opts);
  return [...hackathons, ...contests];
}
