import { readFacts } from "./details";
import { parseStructuredDescription } from "./opportunity-schema";
import { effectiveDeadlineMs } from "./opportunity-trust";
import { pakistanPlace } from "./sources/pakistan";
import type { Category, Opportunity } from "./types";

/**
 * What an opportunity card says about timing, reward and cost.
 *
 * Timing is a structured schedule, laid out the same way on every card:
 *   tile       calendar tile with the key date (month + day), or "anytime"/"open" when undated
 *   primary    the date that matters        "Sun, 22 Nov" · "Closes Fri, 27 Nov" · "27 – 29 Nov"
 *   secondary  the times / window + length  "7:30 AM – 9:00 AM PKT · 1h 30m"
 *   countdown  live, coloured               "Starts in 2h 10m" · "Ends in 1h" · "6 days left"
 *   status     a short pill                 "Today" · "Live now" · "Open now" · "Last day"
 * plus a progress bar while something is running or open.
 *
 * Never invents data: a time of day only appears when the source gives a real one, and
 * missing dates say so. Times are Pakistan time (PKT, UTC+5), the product's audience and a
 * fixed zone, so server and browser format identically. Countdown and progress depend on the
 * clock and are rendered with suppressHydrationWarning by the card.
 */

const TZ = "Asia/Karachi";
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const SOURCE_LABELS: Record<string, string> = {
  remotive: "Remotive",
  arbeitnow: "Arbeitnow",
  himalayas: "Himalayas",
  jobicy: "Jobicy",
  remoteok: "Remote OK",
  workingnomads: "Working Nomads",
  weworkremotely: "We Work Remotely",
  remoshift: "RemoShift",
  openintern: "OpenIntern",
  devpost: "Devpost",
  mlh: "MLH",
  gdg: "GDG Pakistan",
  cncf: "CNCF Community",
  unstop: "Unstop",
  codeforces: "Codeforces",
  atcoder: "AtCoder",
  clist: "CLIST",
  kaggle: "Kaggle",
  mslearn: "Microsoft Learn",
  opendata: "Open Data Pakistan",
  curated: "Curated",
};

/** Human-readable label for a registered source id. */
export function sourceLabel(source: string): string {
  return SOURCE_LABELS[source] ?? source;
}

/** True when the listing is explicitly closed to applicants in Pakistan. */
export function isRestrictedRegion(opp: Pick<Opportunity, "open_to_pakistan">): boolean {
  return opp.open_to_pakistan === "no";
}

type Opp = Pick<
  Opportunity,
  "category" | "starts_at" | "ends_at" | "deadline" | "deadline_state" | "reward" | "is_free" | "cost_kind" | "source" | "posted_at"
>;

export type StatusTone = "live" | "soon" | "upcoming" | "open" | "closing" | "neutral" | "ended";
/** Undated listings still get a calendar tile: a short label on top and an icon below. */
export type TileIcon = "anytime" | "open" | "rolling" | "yearly" | "tba";
export type DateTile = { kind: "date"; month: string; day: string } | { kind: "label"; label: string; icon: TileIcon };
export type Timing = {
  status: string;
  tone: StatusTone;
  tile: DateTile;
  primary: string;
  secondary: string | null;
  countdown: string | null;
  progress: number | null; // 0..1 while running/open
};
export type Chip = { kind: "reward" | "cost"; label: string; text: string; tone: "accent" | "muted" | "neutral" };

// ---------------------------------------------------------------------------
// Formatting helpers (PKT)
// ---------------------------------------------------------------------------

/** Sources whose 23:59 times are our own placeholder for "end of that date" (Devpost periods). */
const DATE_ONLY_END = new Set(["devpost"]);
/** Source of the listing being formatted; opportunityTiming is synchronous, so this is safe. */
let currentSource: string | undefined;

/**
 * Whether a stored time is a real time of day. Placeholders get no time: 00:00 UTC (date-only
 * starts), 01:11:11 (MLH's "time not set"), and 23:59 UTC for Devpost periods. Kaggle's 23:59
 * UTC deadlines are real (4:59 AM PKT the next day) and are shown as such.
 */
export function hasRealTime(iso: string | null | undefined, source = currentSource): boolean {
  if (!iso || typeof iso !== "string") return false;
  if (iso.length <= 10 || !iso.includes("T")) return false;
  const t = iso.slice(11, 19);
  if (t === "00:00:00" || t === "01:11:11") return false;
  if ((t === "23:59:00" || t === "23:59:59") && (!source || DATE_ONLY_END.has(source))) return false;
  return true;
}

const zoneFor = (iso: string) => (hasRealTime(iso) ? TZ : "UTC"); // date-only values are UTC calendar dates

function part(iso: string, opts: Intl.DateTimeFormatOptions): string {
  return new Date(iso).toLocaleDateString("en-GB", { ...opts, timeZone: zoneFor(iso) });
}

/** Calendar key "2026-11-22" in a zone, for day comparisons. */
function dayKey(iso: string | Date, timeZone: string): string {
  return new Date(iso).toLocaleDateString("en-CA", { timeZone });
}

function yearSuffix(iso: string, now: Date): string {
  const z = zoneFor(iso);
  return dayKey(iso, z).slice(0, 4) === dayKey(now, z).slice(0, 4) ? "" : ` ${dayKey(iso, z).slice(0, 4)}`;
}

/** "Sun, 22 Nov" (+ year when not this year) */
function fmtDate(iso: string, now: Date): string {
  return `${part(iso, { weekday: "short" })}, ${part(iso, { day: "numeric", month: "short" })}${yearSuffix(iso, now)}`;
}

/** "7:30 AM" — always with minutes so times line up across cards. */
function fmtTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: TZ });
}

function tileFor(iso: string): DateTile {
  return { kind: "date", month: part(iso, { month: "short" }).toUpperCase(), day: part(iso, { day: "numeric" }) };
}

/** "27 – 29 Nov" · "30 Nov – 4 Dec" */
function dateRange(a: string, b: string, now: Date): string {
  // One-day window: "21 Nov", not "21 – 21 Nov"
  if (part(a, { day: "numeric", month: "short" }) === part(b, { day: "numeric", month: "short" })) {
    return `${part(b, { day: "numeric", month: "short" })}${yearSuffix(b, now)}`;
  }
  const sameMonth = part(a, { month: "short" }) === part(b, { month: "short" });
  const left = sameMonth ? part(a, { day: "numeric" }) : part(a, { day: "numeric", month: "short" });
  return `${left} – ${part(b, { day: "numeric", month: "short" })}${yearSuffix(b, now)}`;
}

function daysAway(iso: string, now: Date): number {
  const z = zoneFor(iso);
  return Math.round((Date.parse(dayKey(iso, z)) - Date.parse(dayKey(now, z))) / DAY);
}

/** Time remaining: "45 min", "3h 10m", "5 days", "3 weeks" */
function span(ms: number): string {
  const m = Math.max(1, Math.round(ms / 60_000));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return m % 60 && h < 6 ? `${h}h ${m % 60}m` : `${h}h`;
  const d = Math.round(ms / DAY);
  if (d < 14) return d === 1 ? "1 day" : `${d} days`;
  const w = Math.round(d / 7);
  return w < 9 ? `${w} weeks` : `${Math.round(d / 30)} months`;
}

/** Event length: "45 min", "1h 30m", "2 hours", "48 hours", "5 days" */
function duration(ms: number): string {
  const m = Math.round(ms / 60_000);
  if (m < 60) return `${m} min`;
  const h = m / 60;
  if (h <= 72 && Number.isInteger(h)) return h === 1 ? "1 hour" : `${h} hours`;
  if (h < 24) return `${Math.floor(h)}h ${m % 60}m`;
  const d = Math.round(ms / DAY);
  return d === 1 ? "1 day" : `${d} days`;
}

/** Countdown to a start: "Starts in 45 min" · "Starts today" · "Starts tomorrow" · "Starts in 5 days" */
function startsIn(iso: string, now: Date): string {
  const ms = Date.parse(iso) - now.getTime();
  if (ms < 6 * HOUR) return `Starts in ${span(ms)}`;
  const n = daysAway(iso, now);
  if (n === 0) return "Starts today";
  if (n === 1) return "Starts tomorrow";
  return `Starts in ${span(Math.max(ms, 2 * DAY))}`;
}

const left = (ms: number) => `${span(ms)} left`;

// ---------------------------------------------------------------------------
// Timing
// ---------------------------------------------------------------------------

export function opportunityTiming(o: Opp, now = new Date()): Timing {
  currentSource = o.source;
  try {
    return timing(o, now);
  } finally {
    currentSource = undefined;
  }
}

function timing(o: Opp, now: Date): Timing {
  const t = now.getTime();
  const { starts_at: start, ends_at: end, deadline } = o;
  const s = start ? Date.parse(start) : null;
  const e = end ? Date.parse(end) : null;
  const d = deadline ? Date.parse(deadline) : null;

  // 1) A scheduled event/contest with a real start time (and maybe an end).
  if (start && s != null && hasRealTime(start)) {
    const hasEnd = !!end && e != null && e > s;
    const sameDay = hasEnd && dayKey(start, TZ) === dayKey(end!, TZ);
    const primary = hasEnd && !sameDay ? `${dateRange(start, end!, now)}` : fmtDate(start, now);
    const times = !hasEnd
      ? `${fmtTime(start)} PKT`
      : sameDay
        ? `${fmtTime(start)} – ${fmtTime(end!)} PKT`
        : `${part(start, { weekday: "short" })} ${fmtTime(start)} → ${part(end!, { weekday: "short" })} ${fmtTime(end!)} PKT`;
    const secondary = hasEnd ? `${times} · ${duration(e! - s)}` : times;
    const base = { tile: tileFor(start), primary, secondary };
    if (hasEnd && t >= s && t < e!) {
      return { ...base, status: "Live now", tone: "live", countdown: `Ends in ${span(e! - t)}`, progress: (t - s) / (e! - s) };
    }
    if (hasEnd && t >= e!) {
      return { ...base, status: "Ended", tone: "ended", countdown: "Event concluded", progress: null };
    }
    if (!hasEnd && t >= s) {
      const isToday = daysAway(start, now) === 0;
      if (isToday && t - s < 4 * HOUR) {
        return { ...base, status: "Happening today", tone: "live", countdown: "Started today", progress: null };
      }
      return { ...base, status: "Completed", tone: "ended", countdown: "Event ended", progress: null };
    }
    const n = daysAway(start, now);
    return {
      ...base,
      status: s - t < 2 * HOUR ? "Starting soon" : n === 0 ? "Today" : n === 1 ? "Tomorrow" : "Upcoming",
      tone: s - t < DAY ? "soon" : "upcoming",
      countdown: startsIn(start, now),
      progress: null,
    };
  }

  // 2) A window with dates only, e.g. a Devpost submission period (stored from 00:00 UTC).
  //    MLH's "01:11:11" means "time not set" on an event, not a window: that goes to case 4.
  if (start && end && s != null && e != null && e > s && start.slice(11, 19) === "00:00:00") {
    const days = Math.max(1, Math.round((e - s) / DAY));
    const what = o.category === "hackathons" ? "Submissions" : "Open";
    const secondary = `${what} ${dateRange(start, end, now)} · ${days === 1 ? "1 day" : `${days} days`}`;
    if (t < s) {
      return {
        status: "Upcoming",
        tone: "upcoming",
        tile: tileFor(start),
        primary: `Opens ${fmtDate(start, now)}`,
        secondary,
        countdown: `Opens in ${span(Math.max(s - t, HOUR))}`,
        progress: null,
      };
    }
    const effE = effectiveDeadlineMs(end, o.source) ?? e;
    const remaining = effE - t;
    return {
      status: remaining <= 0 ? "Closed" : remaining < DAY ? "Last day" : remaining < 3 * DAY ? "Closing soon" : "Open now",
      tone: remaining <= 0 ? "ended" : remaining < 3 * DAY ? "closing" : "open",
      tile: tileFor(end),
      primary: `Closes ${fmtDate(end, now)}`,
      secondary,
      countdown: remaining <= 0 ? "Submissions closed" : left(remaining),
      progress: Math.min(1, Math.max(0, (t - s) / (e - s))),
    };
  }

  // 3) Only a deadline (registration/application closes). Some sources store the event start
  //    as the deadline (MLH, GDG); that is a start date, handled by case 4.
  if (deadline && d != null && d !== s) {
    const effD = effectiveDeadlineMs(deadline, o.source) ?? d;
    const remaining = effD - t;
    return {
      status: remaining <= 0 ? "Closed" : remaining < DAY ? "Last day" : remaining < 3 * DAY ? "Closing soon" : "Open",
      tone: remaining <= 0 ? "ended" : remaining < 3 * DAY ? "closing" : "open",
      tile: tileFor(deadline),
      primary: `Deadline ${fmtDate(deadline, now)}`,
      secondary: hasRealTime(deadline) ? `Closes at ${fmtTime(deadline)} PKT` : "Closes at the end of the day",
      countdown: remaining <= 0 ? "Closed" : left(remaining),
      progress: null,
    };
  }

  // 4) Only a start date with no time yet (e.g. an MLH event whose time is not set).
  if (start && s != null) {
    const hasEnd = !!end && e != null && e > s;
    const multi = hasEnd && dayKey(start, zoneFor(start)) !== dayKey(end!, zoneFor(end!));
    const base = {
      tile: tileFor(start),
      primary: multi ? dateRange(start, end!, now) : fmtDate(start, now),
      secondary: "Time to be announced",
    };

    if (hasEnd) {
      if (t >= e!) {
        return { ...base, status: "Ended", tone: "ended", countdown: "Event concluded", progress: null };
      }
      if (t >= s) {
        return {
          ...base,
          status: "Ongoing",
          tone: "live",
          countdown: `Ends in ${span(e! - t)}`,
          progress: Math.min(1, Math.max(0, (t - s) / (e! - s))),
        };
      }
    } else {
      // No end date: after the start day has elapsed, it is completed, NOT upcoming
      const n = daysAway(start, now);
      if (n < 0) {
        return { ...base, status: "Completed", tone: "ended", countdown: "Event concluded", progress: null };
      }
      if (n === 0) {
        return { ...base, status: "Happening today", tone: "live", countdown: "Happening today", progress: null };
      }
      return {
        ...base,
        status: n === 1 ? "Tomorrow" : "Upcoming",
        tone: n === 1 ? "soon" : "upcoming",
        countdown: startsIn(start, now),
        progress: null,
      };
    }

    const n = daysAway(start, now);
    return {
      ...base,
      status: n === 0 ? "Today" : n === 1 ? "Tomorrow" : "Upcoming",
      tone: n <= 1 ? "soon" : "upcoming",
      countdown: startsIn(start, now),
      progress: null,
    };
  }

  // 5) No dates at all: say what that means for this kind of listing.
  if (o.category === "courses") {
    return { status: "Self-paced", tone: "neutral", tile: { kind: "label", label: "Anytime", icon: "anytime" }, primary: "Start anytime", secondary: "Self-paced · no fixed dates", countdown: null, progress: null };
  }
  if (/practice/i.test(o.reward ?? "")) {
    return { status: "Always open", tone: "open", tile: { kind: "label", label: "Open", icon: "open" }, primary: "No deadline", secondary: "Practice anytime · a good first project", countdown: null, progress: null };
  }
  if (o.category === "jobs" || o.category === "internships" || JOB_FEEDS.has(o.source)) {
    const posted = o.posted_at ? Date.parse(o.posted_at) : null;
    return {
      status: "Rolling",
      tone: "neutral",
      tile: { kind: "label", label: "Rolling", icon: "rolling" },
      primary: "No deadline listed",
      secondary: posted ? `Posted ${span(t - posted)} ago · apply while open` : "Apply while the listing is open",
      countdown: null,
      progress: null,
    };
  }
  if (o.deadline_state === "closed_season") {
    return {
      status: "Season closed",
      tone: "ended",
      tile: { kind: "label", label: "Closed", icon: "tba" },
      primary: "Season closed — check official page",
      secondary: "Check the official page for the next cycle",
      countdown: null,
      progress: null,
    };
  }
  // Hand-checked recurring programmes (scholarships, fellowships, annual fests) have no fixed
  // dates on purpose. Never label them "Open now".
  if (o.deadline_state === "check_source" || o.source === "curated") {
    return {
      status: "Check source",
      tone: "neutral",
      tile: { kind: "label", label: "Check", icon: "yearly" },
      primary: "Deadline not listed — confirm on the official page",
      secondary: "Dates change every cycle · verify on the official page",
      countdown: null,
      progress: null,
    };
  }
  return { status: "No dates", tone: "neutral", tile: { kind: "label", label: "TBA", icon: "tba" }, primary: "Dates not listed", secondary: "The source did not publish dates · check the official page", countdown: null, progress: null };
}

// ---------------------------------------------------------------------------
// Reward and cost chips
// ---------------------------------------------------------------------------

const REWARD_LABEL: Record<Category, string> = {
  hackathons: "Prize",
  competitions: "Prize",
  events: "Prize",
  internships: "Pay",
  jobs: "Pay",
  scholarships: "Funding",
  research: "Funding",
  courses: "Includes",
};
const SAY_NOT_STATED = new Set<Category>(["hackathons", "competitions", "scholarships", "research", "internships", "jobs"]);
/** Job feeds also publish research roles; those are jobs, not research programmes. */
const JOB_FEEDS = new Set(["remotive", "arbeitnow", "himalayas", "jobicy", "remoteok", "workingnomads", "weworkremotely"]);

/** The kind of opportunity a listing really is (a research role from a job board is a job). */
export function displayCategory(o: Pick<Opportunity, "category" | "source">): Category {
  return JOB_FEEDS.has(o.source) && o.category === "research" ? "jobs" : o.category;
}

const NON_ONSITE_LOCATION_RE =
  /\b(remote|online|virtual|hybrid|worldwide|anywhere|global|international|multiple|various|tba|tbd|n\/a)\b/i;

/**
 * Work-mode badge for cards and detail sheets:
 *  - "Remote" when `is_remote` is true and the location text does not already mention remote/online.
 *  - "On-site" for non-remote jobs & internships located in an international place (outside Pakistan),
 *    derived dynamically from `is_remote`, `category`, and `pakistanPlace(location) === null`.
 */
export function workModeLabel(
  o: Pick<Opportunity, "category" | "source" | "is_remote" | "location">,
): "Remote" | "On-site" | null {
  const loc = (o.location ?? "").trim();
  if (o.is_remote) {
    return /remote|online/i.test(loc) ? null : "Remote";
  }
  const kind = displayCategory(o);
  if (kind !== "jobs" && kind !== "internships") return null;
  if (!loc || NON_ONSITE_LOCATION_RE.test(loc) || /\bon[- ]?site\b/i.test(loc)) return null;
  if (pakistanPlace(loc) !== null) return null;
  return "On-site";
}

export function opportunityChips(o: Opp): Chip[] {
  const category = displayCategory(o);
  const chips: Chip[] = [];
  const reward = o.reward?.trim();
  const label = REWARD_LABEL[category];
  const practice = /practice/i.test(reward ?? "");

  // The cost chip already says "Free", so drop a leading "Free · " ("Free · Microsoft Learn badge").
  const shown = !o.is_free ? reward : reward?.replace(/^free\s*(·|-|,)\s*/i, "");
  if (reward && shown && !/^free$/i.test(shown) && !practice) {
    const rated = /^rating$/i.test(reward);
    chips.push({
      kind: "reward",
      label,
      text: rated ? "Rated · no cash prize" : shown,
      tone: rated || /no cash prize/i.test(reward) ? "muted" : "accent",
    });
  } else if (!reward && SAY_NOT_STATED.has(category)) {
    chips.push({ kind: "reward", label, text: `${label} not stated`, tone: "muted" });
  }

  const isFreeProgramme = o.cost_kind ? o.cost_kind === "free_programme" : o.is_free && category !== "jobs" && category !== "internships";
  if (category !== "jobs" && category !== "internships" && o.cost_kind !== "unknown") {
    if (isFreeProgramme) {
      const free = category === "scholarships" || category === "research" ? "Free to apply" : "Free";
      chips.push({ kind: "cost", label: "Cost", text: free, tone: "accent" });
    } else if (o.cost_kind === "paid" || !o.is_free) {
      chips.push({ kind: "cost", label: "Cost", text: "Paid", tone: "neutral" });
    }
  }
  return chips;
}

/** Human-readable relative freshness label from `last_seen_at` / `updated_at`. */
export function formatCheckedAgo(iso: string | null | undefined, nowMs: number): string | null {
  if (!iso) return null;
  const ms = nowMs - Date.parse(iso);
  if (!Number.isFinite(ms) || ms < 0) return null;
  const mins = Math.floor(ms / 60_000);
  if (mins < 60) return `Checked ${Math.max(1, mins)}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `Checked ${hrs}h ago`;
  return `Checked ${Math.floor(hrs / 24)}d ago`;
}

/**
 * The 2-4 short "what is this about" lines on a card. The sync stores them as the first "• "
 * lines of the description (facts read from the source, see src/lib/details.ts). Rows saved
 * before that fall back to the prize/cost facts and the first sentence of the description,
 * so no card is ever empty.
 */
export function cardPoints(o: Opp & { description?: string | null }): string[] {
  const structured = parseStructuredDescription(o.description);
  if (structured) {
    const out: string[] = [...structured.highlights];
    if (out.length < 2) {
      const extras = [
        structured.requirements.education_level !== "unknown" ? `Education: ${structured.requirements.education_level}` : "",
        structured.requirements.min_experience_years !== null ? `Experience: ${structured.requirements.min_experience_years}+ yrs` : "",
        structured.requirements.required_skills.length ? `Skills: ${structured.requirements.required_skills.slice(0, 4).join(", ")}` : "",
        structured.compensation.amount_text ? `Reward: ${structured.compensation.amount_text}` : "",
        structured.summary,
      ];
      for (const p of extras) {
        if (p && !out.some((q) => q.toLowerCase() === p.toLowerCase())) {
          out.push(p.length > 100 ? `${p.slice(0, 99).trimEnd()}…` : p);
        }
        if (out.length >= 4) break;
      }
    }
    return out.slice(0, 4);
  }
  const { points: stored, body } = readFacts(o.description);
  const points = stored.slice(0, 4);
  if (points.length >= 2) return points;
  const chips = opportunityChips(o).map((c) => (c.kind === "cost" ? c.text : `${c.label}: ${c.text}`));
  const first = body
    .split(/(?<=[.!?])\s+|\n+/)
    .map((x) => x.replace(/^•\s*/, "").trim())
    .find((x) => x.length > 20);
  const out = [...points];
  for (const p of [...chips, first]) if (p && !out.some((q) => q.toLowerCase() === p.toLowerCase())) out.push(p.length > 100 ? `${p.slice(0, 99).trimEnd()}…` : p);
  return out.slice(0, 3);
}
