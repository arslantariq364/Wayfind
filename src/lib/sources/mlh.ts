import type { OpportunityInput } from "../types";
import { composeDescription, factDetails } from "../details";
import { extractTags } from "../skills";
import { isJunkTitle, pakistanPlace, pakistanTags } from "./pakistan";
import { inertiaPage, politeText } from "./polite";

/*
 * MLH (Major League Hacking) season events: student hackathons hosted by universities
 * (Toronto, Brown, Georgetown, Boston University, ...). robots.txt allows "/" and blocks
 * only account/admin/"/v4/" paths, so we read the public season page once per run and
 * never call /graphql or /v4/.
 *
 * Site rule: the page is an Inertia.js app; its data ships as JSON in
 * <script data-page="app">. We read props.upcomingEvents rather than scraping markup.
 */

type MlhEvent = {
  id: string;
  slug: string;
  name: string;
  status: string; // "pending" | "in_progress" | "completed"
  startsAt: string;
  endsAt: string;
  location: string | null;
  formatType: "physical" | "digital" | "hybrid" | string;
  websiteUrl: string | null;
  url: string | null;
  logoUrl: string | null;
  region: string | null;
  organizationName?: string | null;
  customFields?: { hackathon_focus?: string[]; underserved_types?: string[] };
  venueAddress?: { city?: string; state?: string; country?: string } | null;
};

/** MLH seasons run Aug–Jul and are named after the year they end in ("2027" = Aug 2026 – Jul 2027). */
export function mlhSeason(now = new Date()): number {
  return now.getUTCMonth() >= 7 ? now.getUTCFullYear() + 1 : now.getUTCFullYear();
}

export async function fetchMlh(opts: { fetchText?: (url: string) => Promise<string> } = {}): Promise<OpportunityInput[]> {
  const season = mlhSeason();
  const fetchText = opts.fetchText ?? ((url: string) => politeText(url));
  const html = await fetchText(`https://www.mlh.com/seasons/${season}/events`);
  const page = inertiaPage<{ props?: { upcomingEvents?: MlhEvent[] } }>(html);
  const events = page?.props?.upcomingEvents;
  if (!Array.isArray(events)) throw new Error("MLH page layout changed: props.upcomingEvents not found");

  const out: OpportunityInput[] = [];
  for (const e of events) {
    if (e.status === "completed" || isJunkTitle(e.name)) continue;
    const start = new Date(e.startsAt);
    const end = new Date(e.endsAt);
    // Skip events already under way: you cannot join a hackathon mid-event.
    if (isNaN(+start) || isNaN(+end) || start.getTime() < Date.now()) continue;

    const online = e.formatType === "digital";
    const mode = e.formatType === "hybrid" ? "Hybrid" : online ? "Online" : "In-person";
    const country = e.venueAddress?.country ?? null;
    const location = online ? "Online" : [e.location?.trim(), country].filter(Boolean).join(", ") || "In person";
    const pk = online ? null : pakistanPlace(location, country === "PK" ? "Pakistan" : null);
    const focus = e.customFields?.hackathon_focus ?? [];
    const audienceRestrictions = (e.customFields?.underserved_types ?? []).map((x) => x.trim()).filter(Boolean);
    const durationHrs = Math.max(1, Math.round((end.getTime() - start.getTime()) / 3_600_000));
    const link = e.websiteUrl || (e.url ? `https://www.mlh.com${e.url}` : `https://www.mlh.com/events/${e.slug}`);
    const isHighSchoolOnly = audienceRestrictions.some((r) => /high school/i.test(r));

    const eligLines = [
      ...(audienceRestrictions.length
        ? [`Restricted / Focus audience: ${audienceRestrictions.join(", ")}`]
        : ["MLH student hackathon: typically open to current university/college students and recent graduates (within 12 months); check the official event site for exact age, school and travel-reimbursement rules."]),
      `Format & Venue: ${mode}${online ? "" : ` · ${location}`}${e.region ? ` (${e.region} region)` : ""}`,
      `Duration: ${durationHrs} hours · Free to attend`,
    ];

    const reqLines = [
      focus.length ? `Tracks / Focus: ${focus.join(", ")}` : null,
      "Follow the MLH Code of Conduct and build a new project during the hackathon window.",
      online ? null : "Requires physical attendance at the listed venue.",
    ].filter((x): x is string => !!x);

    const cardElig = audienceRestrictions.length
      ? `Eligibility: ${audienceRestrictions.slice(0, 2).join(" · ")}`
      : null;

    out.push({
      source: "mlh",
      external_id: e.id,
      category: "hackathons",
      title: e.name.trim(),
      organization: e.organizationName?.trim() || "Major League Hacking",
      description: composeDescription(
        [
          { heading: "Eligibility", body: eligLines },
          { heading: "Requirements", body: reqLines },
          {
            heading: "Overview",
            body: `${mode} student hackathon in the MLH ${season} season${focus.length ? ` focusing on ${focus.join(", ")}` : ""}. Check the event website for registration, team size limits, and travel support.`,
          },
        ],
        2500,
      ),
      url: link,
      logo_url: e.logoUrl,
      location,
      is_remote: online,
      is_free: true,
      reward: null,
      tags: [
        ...new Set([
          ...extractTags(e.name, focus.join(" ")),
          ...focus.map((f) => f.toLowerCase()),
          "student hackathon",
          ...(isHighSchoolOnly ? ["high school"] : ["university"]),
          ...(pk ? pakistanTags(pk) : []),
        ]),
      ],
      details: factDetails(
        [
          `${mode} student hackathon · free`,
          cardElig,
          `${durationHrs} hours · MLH ${season} season`,
          focus.length ? `Focus: ${focus.slice(0, 3).join(", ")}` : null,
          online ? null : `Venue: ${location}`,
        ],
        { format: mode, eligibility: cardElig ?? "Students (check the event site)" },
      ),
      starts_at: start.toISOString(),
      ends_at: end.toISOString(),
      // MLH lists event dates, not registration deadlines; the event start is the last useful date.
      deadline: start.toISOString(),
      posted_at: null,
    });
  }
  return out;
}
