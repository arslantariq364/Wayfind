import type { OpportunityInput } from "../types";
import { composeDescription, factDetails } from "../details";
import { asArray, defaultFetchJson, pastBudget, type FetchJson } from "./util";
import { politeJSON } from "./polite";

/*
 * Coding contests from official APIs only.
 *  - Codeforces: official public API.
 *  - CLIST (clist.by/api/v4): official API with a free key. This is the legal way to list
 *    LeetCode, CodeChef and AtCoder rounds: LeetCode and CodeChef terms forbid scraping, so
 *    we never call their sites directly. Limit: 10 requests/minute; we make one.
 *  - Kaggle: official API with an account token.
 * CLIST and Kaggle are skipped (empty result, no error) until their keys are set.
 *
 * Note: clist.by/robots.txt has "Disallow: /api/" for crawlers (it keeps search engines from
 * indexing API pages). Our call is an authenticated API request with a key, which CLIST's
 * API documentation invites, so like the other official APIs it skips the crawler check.
 */

const hours = (sec: number) => {
  const h = sec / 3600;
  return h >= 24 ? `${Math.round(h / 24)} days` : `${+h.toFixed(1)} hours`;
};

export async function fetchCodeforces(opts: { fetchJSON?: FetchJson } = {}): Promise<OpportunityInput[]> {
  const url = "https://codeforces.com/api/contest.list?gym=false";
  const data = (opts.fetchJSON ? await opts.fetchJSON(url) : await politeJSON(url, { robots: false })) as {
    result?: { id: number; name: string; type: string; phase: string; durationSeconds: number; startTimeSeconds?: number }[];
  };
  const contests = asArray<{
    id: number;
    name: string;
    type: string;
    phase: string;
    durationSeconds: number;
    startTimeSeconds?: number;
  }>(data?.result);
  return contests
    .filter((c) => c.phase === "BEFORE" && c.startTimeSeconds)
    .map((c) => {
      const start = new Date(c.startTimeSeconds! * 1000);
      const div = c.name.match(/Div\. ?(\d)/)?.[1];
      const divEligibility =
        div === "1"
          ? "Rated for Division 1 (high-rated contestants, rating 1900+); lower-rated users can usually join Div. 2 instead."
          : div === "2"
            ? "Open to intermediate contestants (typically rating below 1900–2100 for rated participation)."
            : div === "3" || div === "4"
              ? `Beginner-friendly (rated for Division ${div} / newer and lower-rated contestants).`
              : "Open to all registered Codeforces participants worldwide.";
      return {
        source: "codeforces",
        external_id: String(c.id),
        category: "competitions",
        title: c.name,
        organization: "Codeforces",
        description: composeDescription([
          {
            heading: "Eligibility",
            body: [
              "Online · Free · Open worldwide (free Codeforces account required)",
              divEligibility,
            ],
          },
          {
            heading: "Format & Requirements",
            body: [
              `${c.type} scoring format · Duration: ${hours(c.durationSeconds)}${div ? ` · Division ${div}` : ""}`,
              "Individual competitive programming round — register on Codeforces before the contest starts.",
              "Typical languages: C++, Python, Java, Rust, Go and more.",
            ],
          },
        ]),
        url: `https://codeforces.com/contests/${c.id}`,
        logo_url: null,
        location: "Online",
        is_remote: true,
        is_free: true,
        reward: "Rating",
        tags: ["algorithms", "c++", "python", "java", ...(div === "3" || div === "4" ? ["beginner friendly"] : [])],
        details: factDetails(
          [
            `Online · free · rated · ${hours(c.durationSeconds)}`,
            `${c.type} format${div ? ` · Division ${div}` : ""}`,
            div === "3" || div === "4" ? "Beginner friendly" : div === "1" ? "For high-rated contestants" : div === "2" ? "For intermediate contestants" : null,
            "Typical languages: C++, Python, Java and more",
          ],
          { format: "Online", duration: hours(c.durationSeconds) },
        ),
        starts_at: start.toISOString(),
        ends_at: new Date(start.getTime() + c.durationSeconds * 1000).toISOString(),
        deadline: start.toISOString(),
        posted_at: null,
      } satisfies OpportunityInput;
    });
}

// ---------------------------------------------------------------------------
// CLIST
// ---------------------------------------------------------------------------
type ClistContest = {
  id: number;
  event: string;
  host: string;
  href: string;
  start: string; // UTC, e.g. "2026-11-22T02:30:00"
  end: string;
  duration: number; // seconds
};

const CLIST_RESOURCES: Record<string, { org: string; tags: string[]; contests: string }> = {
  "leetcode.com": { org: "LeetCode", tags: ["algorithms", "python", "java", "c++", "javascript", "beginner friendly"], contests: "https://leetcode.com/contest/" },
  "codechef.com": { org: "CodeChef", tags: ["algorithms", "c++", "python", "java"], contests: "https://www.codechef.com/contests" },
  "atcoder.jp": { org: "AtCoder", tags: ["algorithms", "c++", "python"], contests: "https://atcoder.jp/contests/" },
};

/**
 * CLIST sometimes serves links with the domain glued to the path
 * ("https://www.codechef.comSTART266"). Repair those; if a link still does not point at the
 * platform, use the platform's contests page rather than send students to a broken page.
 */
export function clistLink(href: string, host: string, fallback: string): string {
  const escaped = host.replace(/\./g, "\\.");
  const fixed = href.trim().replace(new RegExp(`^(https?://(?:www\\.)?${escaped})(?=[^/?#:])`, "i"), "$1/");
  try {
    const u = new URL(fixed);
    return u.hostname === host || u.hostname.endsWith(`.${host}`) ? u.toString() : fallback;
  } catch {
    return fallback;
  }
}

const utc = (s: string) => new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`);

export async function fetchClist(opts: { fetchJSON?: FetchJson } = {}): Promise<OpportunityInput[]> {
  const user = process.env.CLIST_USERNAME;
  const key = process.env.CLIST_API_KEY;
  if (!user || !key) {
    console.info("clist: CLIST_USERNAME / CLIST_API_KEY not set, skipping (LeetCode, CodeChef, AtCoder contests)");
    return [];
  }
  const params = new URLSearchParams({
    upcoming: "true",
    resource__in: Object.keys(CLIST_RESOURCES).join(","),
    order_by: "start",
    limit: "100",
    format: "json",
  });
  const url = `https://clist.by/api/v4/contest/?${params}`;
  const data = (opts.fetchJSON
    ? await opts.fetchJSON(url, { robots: false, headers: { Authorization: `ApiKey ${user}:${key}` } })
    : await politeJSON<{ objects?: ClistContest[] }>(url, {
        robots: false,
        headers: { Authorization: `ApiKey ${user}:${key}` },
      })) as { objects?: ClistContest[] };

  const contests = asArray<ClistContest>(data?.objects);
  return contests.flatMap((c) => {
    const meta = CLIST_RESOURCES[c.host];
    const start = utc(c.start);
    const end = utc(c.end);
    if (!meta || isNaN(+start) || start.getTime() < Date.now()) return [];
    const levelNote = /beginner|\babc\b/i.test(c.event)
      ? "Beginner-friendly round (great for students and newer competitive programmers)."
      : /\barc\b|regular/i.test(c.event)
        ? "Intermediate / regular rated round."
        : /\bagc\b|grand/i.test(c.event)
          ? "Advanced / high-difficulty rated round."
          : "Open to all skill levels.";
    return [
      {
        source: "clist",
        external_id: String(c.id),
        category: "competitions",
        title: c.event.trim(),
        organization: meta.org,
        description: composeDescription([
          {
            heading: "Eligibility",
            body: [
              `Online · Free · Open worldwide (requires a free ${meta.org} account)`,
              levelNote,
            ],
          },
          {
            heading: "Format & Requirements",
            body: [
              `${hours(c.duration)} rated algorithmic programming contest on ${meta.org}.`,
              `Register on ${meta.org} before the start time. Schedule via CLIST API.`,
            ],
          },
        ]),
        url: clistLink(c.href, c.host, meta.contests),
        logo_url: null,
        location: "Online",
        is_remote: true,
        is_free: true,
        reward: "Rating",
        tags: meta.tags,
        details: factDetails(
          [`Online · free · rated · ${hours(c.duration)}`, `On ${meta.org}`, /beginner|abc\b/i.test(c.event) ? "Beginner friendly" : null],
          { format: "Online", duration: hours(c.duration) },
        ),
        starts_at: start.toISOString(),
        ends_at: isNaN(+end) ? null : end.toISOString(),
        deadline: start.toISOString(),
        posted_at: null,
      } satisfies OpportunityInput,
    ];
  });
}

// ---------------------------------------------------------------------------
// Kaggle
// ---------------------------------------------------------------------------
type KaggleCompetition = {
  id?: number;
  ref?: string; // full URL in current API responses
  title?: string;
  url?: string;
  deadline?: string;
  category?: string; // "Featured" | "Research" | "Playground" | "Getting Started" | ...
  reward?: string; // "50,000 Usd" | "Knowledge" | "Swag" | ...
  organizationName?: string;
  tags?: Array<{ name?: string; ref?: string }>;
  description?: string; // one-line summary, when the API includes it
  evaluationMetric?: string;
  maxTeamSize?: number;
  teamCount?: number;
};

/** New single API token (KGAT_..., Bearer) or the legacy kaggle.json username + key (Basic). */
function kaggleAuth(): string | null {
  const token = process.env.KAGGLE_API_TOKEN;
  if (token) return `Bearer ${token}`;
  const user = process.env.KAGGLE_USERNAME;
  const key = process.env.KAGGLE_KEY;
  return user && key ? `Basic ${Buffer.from(`${user}:${key}`).toString("base64")}` : null;
}

/** "50,000 Usd" -> "$50,000 in prizes"; say plainly when Kaggle offers no cash. */
function kaggleReward(r: string | undefined): string | null {
  if (!r) return null;
  if (/knowledge|kudos|points/i.test(r)) return "Knowledge (no cash prize)";
  if (/swag/i.test(r)) return "Swag (no cash prize)";
  const usd = r.match(/^([\d,]+)\s*usd$/i);
  return usd ? `$${usd[1]} in prizes` : r;
}

const KAGGLE_PAGES = 5;
/** Kaggle gives always-open practice competitions a placeholder deadline years away. */
const PLACEHOLDER_DEADLINE_MS = 2 * 365 * 86_400_000;
/** One source may not consume the whole serverless route; partial results beat none. */
const DEFAULT_SOURCE_BUDGET_MS = 150_000;

export async function fetchKaggle(opts: { fetchJSON?: FetchJson; budgetMs?: number } = {}): Promise<OpportunityInput[]> {
  const auth = kaggleAuth();
  if (!auth) {
    console.info("kaggle: KAGGLE_API_TOKEN (or KAGGLE_USERNAME / KAGGLE_KEY) not set, skipping");
    return [];
  }

  const fetchJSON: FetchJson = opts.fetchJSON ?? defaultFetchJson;
  const budgetMs = opts.budgetMs ?? DEFAULT_SOURCE_BUDGET_MS;
  const startedAt = Date.now();
  const out = new Map<string, OpportunityInput>();
  for (let page = 1; page <= KAGGLE_PAGES; page++) {
    if (pastBudget(startedAt, budgetMs)) break;
    let list: KaggleCompetition[];
    try {
      list = asArray<KaggleCompetition>(await fetchJSON(`https://www.kaggle.com/api/v1/competitions/list?sortBy=latestDeadline&page=${page}`, { headers: { Authorization: auth } }));
    } catch (e) {
      if (page === 1) throw e;
      // A failed later page keeps the competitions already parsed; the source is partial, not gone.
      console.warn(`kaggle: page ${page} failed; keeping ${out.size} competitions`);
      break;
    }
    if (!list.length) break;

    for (const c of list) {
      const slug = c.ref?.replace(/^https?:\/\/www\.kaggle\.com\/competitions\//, "").replace(/\/$/, "") ?? null;
      const deadline = c.deadline ? new Date(c.deadline) : null;
      if (!c.title || !slug || !deadline || isNaN(+deadline) || deadline.getTime() < Date.now()) continue;

      const practice = /getting started/i.test(c.category ?? "") || deadline.getTime() - Date.now() > PLACEHOLDER_DEADLINE_MS;
      const tags = (c.tags ?? []).map((t) => (t.name ?? t.ref ?? "").toLowerCase()).filter(Boolean);
      const id = String(c.id ?? slug);
      out.set(id, {
        source: "kaggle",
        external_id: id,
        category: "competitions",
        title: c.title.trim(),
        organization: c.organizationName?.trim() || "Kaggle",
        description: composeDescription([
          {
            heading: "Eligibility & Format",
            body: [
              `Online · Free · ${practice ? "Always-open practice competition (no deadline, beginner friendly)" : `${c.category ?? "Kaggle"} machine learning competition`}`,
              "Open to registered Kaggle users worldwide subject to each competition's official rules and age/country terms.",
              c.maxTeamSize ? `Maximum team size: up to ${c.maxTeamSize} members` : null,
              c.evaluationMetric ? `Evaluation metric: ${c.evaluationMetric}` : null,
              c.teamCount ? `Active participation: ${c.teamCount.toLocaleString()} teams competing` : null,
            ].filter((x): x is string => !!x),
          },
          {
            heading: "Overview",
            body: [
              c.description?.trim() ?? "",
              practice
                ? "A good first machine learning project with public notebooks and datasets to learn from."
                : "Build models, submit predictions and climb the leaderboard before the submission deadline.",
            ]
              .filter(Boolean)
              .join(" "),
          },
        ]),
        url: c.url ?? `https://www.kaggle.com/competitions/${slug}`,
        logo_url: null,
        location: "Online",
        is_remote: true,
        is_free: true,
        reward: practice ? "Practice · no deadline" : kaggleReward(c.reward),
        tags: [...new Set(["machine learning", "data science", "python", ...(practice ? ["beginner friendly"] : []), ...tags])],
        details: factDetails(
          [
            `Online · free · ${practice ? "practice, no deadline" : `${c.category ?? "Kaggle"} competition`}`,
            practice ? "Beginner friendly · public notebooks" : (kaggleReward(c.reward) ?? "Prize not stated"),
            c.description?.trim() || null,
            [c.maxTeamSize ? `Teams up to ${c.maxTeamSize}` : null, c.teamCount ? `${c.teamCount.toLocaleString()} teams` : null].filter(Boolean).join(" · ") || null,
          ],
          { format: "Online" },
        ),
        starts_at: null,
        // Practice competitions carry a placeholder deadline (e.g. 2030); showing it would be false.
        deadline: practice ? null : deadline.toISOString(),
        posted_at: null,
      } satisfies OpportunityInput);
    }

    // Sorted by latest deadline first: once a page reaches deadlines already passed, later pages are older.
    if (list.some((c) => c.deadline && new Date(c.deadline).getTime() < Date.now())) break;
  }
  return [...out.values()];
}
