import { SITE } from "../site";

/**
 * Polite fetcher shared by every scraper (see Opportunity_Finder_Pakistan_Data_Sources §2.4):
 *  - identifies itself honestly (never a fake browser user agent)
 *  - reads robots.txt before crawling a host and refuses disallowed paths
 *  - waits at least MIN_GAP_MS between requests to the same host, longer if Crawl-delay says so
 *  - stops on bot protection (Cloudflare challenge, 403/429): we never try to get around it
 *
 * Documented official APIs (Codeforces, CLIST, Kaggle, Microsoft Learn) pass `robots: false`
 * because their API terms, not robots.txt, govern access. Everything scraped from pages or
 * undocumented JSON goes through the robots check.
 */

export const BOT_UA = `WayfindBot/1.0 (+${SITE.url}/bot; opportunity aggregator; links back to every source)`;
const MIN_GAP_MS = 2_000;
const MAX_CRAWL_DELAY_MS = 10_000;

export class BlockedError extends Error {
  constructor(url: string, reason: string) {
    super(`Blocked by ${new URL(url).host}: ${reason}. Not retrying (bot protection is never bypassed).`);
    this.name = "BlockedError";
  }
}

export class DisallowedError extends Error {
  constructor(url: string) {
    super(`robots.txt disallows ${url} for our bot; skipped.`);
    this.name = "DisallowedError";
  }
}

// ---------------------------------------------------------------------------
// robots.txt (RFC 9309): group for our agent or "*", longest matching rule wins,
// Allow wins ties, "*" matches any sequence and a trailing "$" anchors the end.
// ---------------------------------------------------------------------------
type Rule = { allow: boolean; pattern: string };
type Robots = { rules: Rule[]; crawlDelayMs: number | null };

export function parseRobots(txt: string, agent = "wayfindbot"): Robots {
  type Group = { agents: string[]; rules: Rule[]; delay: number | null };
  const groups: Group[] = [];
  let cur: Group | null = null;
  let lastWasAgent = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    if (!line) continue;
    const i = line.indexOf(":");
    if (i < 0) continue;
    const key = line.slice(0, i).trim().toLowerCase();
    const val = line.slice(i + 1).trim();
    if (key === "user-agent") {
      if (!cur || !lastWasAgent) groups.push((cur = { agents: [], rules: [], delay: null }));
      cur.agents.push(val.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!cur) continue;
    if (key === "allow" || key === "disallow") {
      if (val) cur.rules.push({ allow: key === "allow", pattern: val });
    } else if (key === "crawl-delay") {
      const n = Number(val);
      if (Number.isFinite(n) && n > 0) cur.delay = n;
    }
  }
  const mine = groups.filter((g) => g.agents.some((a) => a !== "*" && agent.includes(a)));
  const chosen = mine.length ? mine : groups.filter((g) => g.agents.includes("*"));
  const delay = chosen.map((g) => g.delay).find((d) => d != null) ?? null;
  return {
    rules: chosen.flatMap((g) => g.rules),
    crawlDelayMs: delay == null ? null : Math.min(delay * 1000, MAX_CRAWL_DELAY_MS),
  };
}

function patternToRegex(pattern: string): RegExp {
  const anchored = pattern.endsWith("$");
  const body = (anchored ? pattern.slice(0, -1) : pattern)
    .split("*")
    .map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${body}${anchored ? "$" : ""}`);
}

export function isAllowed(robots: Robots, pathAndQuery: string): boolean {
  let best: Rule | null = null;
  for (const r of robots.rules) {
    if (!patternToRegex(r.pattern).test(pathAndQuery)) continue;
    if (!best || r.pattern.length > best.pattern.length || (r.pattern.length === best.pattern.length && r.allow)) best = r;
  }
  return best ? best.allow : true;
}

// ---------------------------------------------------------------------------
// Per-run state: robots cache and per-host pacing (a sync run is one process).
// ---------------------------------------------------------------------------
const robotsCache = new Map<string, Promise<Robots>>();
const hostQueue = new Map<string, Promise<void>>();
const lastHit = new Map<string, number>();

async function loadRobots(origin: string): Promise<Robots> {
  let p = robotsCache.get(origin);
  if (!p) {
    p = (async () => {
      try {
        const res = await fetch(`${origin}/robots.txt`, {
          headers: { "User-Agent": BOT_UA },
          signal: AbortSignal.timeout(15_000),
          cache: "no-store",
        });
        // 4xx = no rules published (RFC 9309 §2.3.1.3); 5xx/network = assume full disallow.
        if (res.status >= 500) return { rules: [{ allow: false, pattern: "/" }], crawlDelayMs: null };
        if (!res.ok) return { rules: [], crawlDelayMs: null };
        return parseRobots(await res.text());
      } catch {
        return { rules: [{ allow: false, pattern: "/" }], crawlDelayMs: null };
      }
    })();
    robotsCache.set(origin, p);
  }
  return p;
}

/** Serialise requests per host and keep at least `gapMs` between the end of one and the start of the next. */
export async function paceHost<T>(host: string, gapMs: number, run: () => Promise<T>): Promise<T> {
  const prev = hostQueue.get(host) ?? Promise.resolve();
  let release!: () => void;
  const mine = new Promise<void>((r) => (release = r));
  hostQueue.set(host, prev.then(() => mine));
  await prev;
  try {
    const wait = (lastHit.get(host) ?? 0) + gapMs - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    return await run();
  } finally {
    lastHit.set(host, Date.now());
    release();
  }
}

/** Test-only helper to clear per-host queues and timestamps between unit tests. */
export function resetPolitePacingForTests(): void {
  hostQueue.clear();
  lastHit.clear();
}

export function looksLikeChallenge(res: Response, body: string): boolean {
  if (res.headers.get("cf-mitigated") === "challenge") return true;
  if (res.status === 403 || res.status === 429) {
    return /just a moment|cf-chl|challenge-platform|attention required|captcha/i.test(body) || res.status === 403 || res.status === 429;
  }
  if (res.status === 503) {
    return /just a moment|cf-chl|challenge-platform|attention required|captcha/i.test(body);
  }
  return false;
}

export type PoliteOptions = {
  /** Check robots.txt first (default true). Pass false only for documented official APIs. */
  robots?: boolean;
  accept?: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
};

export async function politeText(url: string, opts: PoliteOptions = {}): Promise<string> {
  const u = new URL(url);
  let gap = MIN_GAP_MS;
  if (opts.robots !== false) {
    const robots = await loadRobots(u.origin);
    if (!isAllowed(robots, u.pathname + u.search)) throw new DisallowedError(url);
    gap = Math.max(gap, robots.crawlDelayMs ?? 0);
  }
  return paceHost(u.host, gap, async () => {
    const res = await fetch(url, {
      headers: { "User-Agent": BOT_UA, Accept: opts.accept ?? "text/html,application/json;q=0.9", ...opts.headers },
      signal: AbortSignal.timeout(opts.timeoutMs ?? 25_000),
      cache: "no-store",
      redirect: "follow",
    });
    const body = await res.text();
    if (looksLikeChallenge(res, body)) throw new BlockedError(url, `HTTP ${res.status}`);
    if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
    return body;
  });
}

export async function politeJSON<T>(url: string, opts: PoliteOptions = {}): Promise<T> {
  return JSON.parse(await politeText(url, { accept: "application/json", ...opts })) as T;
}

// ---------------------------------------------------------------------------
// Page data extractors: prefer the structured data a page already ships over CSS
// selectors, which break whenever a site restyles.
// ---------------------------------------------------------------------------

/** Next.js pages router: <script id="__NEXT_DATA__" type="application/json">…</script> */
export function nextData<T = unknown>(html: string): T | null {
  const m = html.match(/<script id="__NEXT_DATA__" type="application\/json"[^>]*>([\s\S]*?)<\/script>/);
  return m ? (JSON.parse(m[1]!) as T) : null;
}

/** Inertia.js: <script data-page="app" type="application/json">{component, props}</script> */
export function inertiaPage<T = unknown>(html: string): T | null {
  const m = html.match(/<script data-page="app" type="application\/json"[^>]*>([\s\S]*?)<\/script>/);
  return m ? (JSON.parse(m[1]!) as T) : null;
}

/** All schema.org JSON-LD blocks on a page, flattened. */
export function jsonLd(html: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const m of html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
    try {
      const v = JSON.parse(m[1]!) as unknown;
      for (const x of Array.isArray(v) ? v : [v]) if (x && typeof x === "object") out.push(x as Record<string, unknown>);
    } catch {
      // ignore malformed blocks
    }
  }
  return out;
}

/** <loc> entries from a sitemap. */
export function sitemapLocs(xml: string): string[] {
  return [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1]!.replace(/&amp;/g, "&"));
}
