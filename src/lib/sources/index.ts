import type { OpportunityInput } from "../types";
import { fetchArbeitnow, fetchArbeitnowWithCheckpoint } from "./arbeitnow";
import { fetchAtCoder } from "./atcoder";
import { fetchCncfEvents, fetchCncfWithCheckpoint } from "./cncf";
import { fetchClist, fetchCodeforces, fetchKaggle } from "./contests";
import { getCurated } from "./curated";
import { fetchDevpost } from "./devpost";
import { fetchGdgPakistan, fetchGdgPakistanWithCheckpoint } from "./gdg";
import { fetchHimalayas, fetchHimalayasWithCheckpoint } from "./himalayas";
import { fetchJobicy, fetchJobicyWithCheckpoint } from "./jobicy";
import { fetchMlh } from "./mlh";
import { fetchMicrosoftLearn } from "./mslearn";
import { fetchOpenDataPakistan } from "./opendata";
import { normalizeFetcherOutput, runWorkerPool, type SeenUrlRecord, type SourceFetchContext, type SourceFetcherFn } from "./pool";
import { fetchRemoteOk } from "./remoteok";
import { fetchRemotive } from "./remotive";
import { fetchRemoshift, fetchRemoshiftWithCheckpoint } from "./remoshift";
import { fetchOpenIntern, fetchOpenInternWithCheckpoint } from "./openintern";
import { fetchUnstop } from "./unstop";
import { fetchWeWorkRemotely } from "./weworkremotely";
import { fetchWorkingNomads } from "./workingnomads";

/*
 * Every source the daily sync pulls, and how. Each one was checked against the site's
 * robots.txt / terms (see docs in each file). Sites whose terms forbid scraping
 * (LeetCode, CodeChef, Coursera, LinkedIn, Rozee.pk, ...) are never fetched; LeetCode,
 * CodeChef and AtCoder contest times come from the official CLIST API instead.
 *
 * Add a platform by writing a fetcher (use ./polite for anything that is not a documented
 * official API) and registering it here.
 */
export const SOURCES: Record<string, () => Promise<OpportunityInput[]>> = {
  remotive: fetchRemotive, // official public jobs API
  arbeitnow: () => fetchArbeitnow(4), // official public jobs API (4 pages, 1s pause)
  himalayas: fetchHimalayas, // official public JSON API; robots.txt allows
  jobicy: fetchJobicy, // official public v2 JSON API
  remoteok: fetchRemoteOk, // official public JSON API; robots allows & links back to remoteok.com
  workingnomads: fetchWorkingNomads, // official public JSON API; robots.txt Disallow empty
  weworkremotely: fetchWeWorkRemotely, // public RSS feeds; robots.txt Allow: /
  remoshift: fetchRemoshift, // official open data API; live remote tech jobs & internships from ATS feeds
  openintern: fetchOpenIntern, // official public API; live remote tech internships from ATS feeds
  devpost: () => fetchDevpost(), // allowed by robots; global + Pakistan in-person
  mlh: fetchMlh, // allowed by robots; university hackathons
  gdg: fetchGdgPakistan, // allowed by robots (Crawl-delay 2); PK city + campus chapters
  cncf: fetchCncfEvents, // allowed by robots (Crawl-delay 2); PK + online CNCF events
  unstop: fetchUnstop, // robots allows /api/public/*; strict Pakistan / open-to-all filter
  codeforces: fetchCodeforces, // official API
  atcoder: fetchAtCoder, // robots allows /contests/ upcoming table
  clist: fetchClist, // official API (key): LeetCode, CodeChef, AtCoder
  kaggle: fetchKaggle, // official API (key)
  mslearn: fetchMicrosoftLearn, // official API
  opendata: fetchOpenDataPakistan, // official CKAN API (Crawl-delay 10); Pakistan research datasets
  curated: async () => getCurated(), // hand-checked MANUAL sources
};

export const CHECKPOINT_SOURCES: Partial<Record<keyof typeof SOURCES, SourceFetcherFn>> = {
  arbeitnow: (ctx) => fetchArbeitnowWithCheckpoint(4, { budgetMs: ctx.budgetMs, cursor: ctx.cursor }),
  himalayas: (ctx) => fetchHimalayasWithCheckpoint({ budgetMs: ctx.budgetMs, cursor: ctx.cursor }),
  jobicy: (ctx) => fetchJobicyWithCheckpoint({ budgetMs: ctx.budgetMs, cursor: ctx.cursor }),
  remoshift: (ctx) => fetchRemoshiftWithCheckpoint({ budgetMs: ctx.budgetMs, cursor: ctx.cursor }),
  openintern: (ctx) => fetchOpenInternWithCheckpoint({ budgetMs: ctx.budgetMs, cursor: ctx.cursor }),
  gdg: (ctx) =>
    fetchGdgPakistanWithCheckpoint({
      totalBudgetMs: ctx.budgetMs,
      cursor: ctx.cursor,
      seenHashes: ctx.seenHashes,
    }),
  cncf: (ctx) =>
    fetchCncfWithCheckpoint({
      totalBudgetMs: ctx.budgetMs,
      cursor: ctx.cursor,
      seenHashes: ctx.seenHashes,
    }),
};

/**
 * Refresh tiers (scheduled by .github/workflows/sync.yml):
 *  - fast, every 6 h:  listings with close deadlines or frequent changes (hackathons, contests, jobs)
 *  - slow, every 12 h: sources that change slowly or are heavy to crawl (GDG chapters, MLH season,
 *                      course catalogue, curated programmes)
 * "all" runs both (the once-a-day Vercel cron uses it as a fallback).
 */
export const TIERS = {
  fast: [
    "devpost",
    "unstop",
    "codeforces",
    "atcoder",
    "clist",
    "kaggle",
    "remotive",
    "arbeitnow",
    "himalayas",
    "jobicy",
    "remoteok",
    "workingnomads",
    "weworkremotely",
    "remoshift",
    "openintern",
  ],
  slow: ["gdg", "cncf", "mlh", "mslearn", "opendata", "curated"],
} as const satisfies Record<string, readonly (keyof typeof SOURCES)[]>;

export type Tier = keyof typeof TIERS | "all";

export function isTier(v: string | null): v is Tier {
  return v === "all" || (v != null && v in TIERS);
}

export function sourceNamesFor(tier: Tier, onlySources?: string[]): string[] {
  if (onlySources?.length) {
    const allowed = new Set(onlySources);
    return Object.keys(SOURCES).filter((name) => allowed.has(name));
  }
  const names: readonly string[] = tier === "all" ? Object.keys(SOURCES) : TIERS[tier];
  return Object.keys(SOURCES).filter((name) => names.includes(name));
}

/** Per-source time budget, so one slow site cannot stall the whole sync (route limit is 300 s). */
const SOURCE_TIMEOUT_MS = 35_000;
export const ROUTE_FETCH_BUDGET_MS = 120_000;
export const DEFAULT_POOL_CONCURRENCY = 15;

function withTimeout<T>(p: Promise<T>, ms: number, name: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    p,
    new Promise<T>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${name}: timed out after ${ms / 1000}s`)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

export type SourceResult = {
  source: string;
  ok: boolean;
  count: number;
  error?: string;
  partial?: boolean;
  nextCursor?: string | null;
  skippedReason?: string;
  seenUrls?: SeenUrlRecord[];
};

export type FetchAllSourcesOptions = {
  parallel?: boolean;
  concurrency?: number;
  routeBudgetMs?: number;
  checkpoints?: Map<string, string | null>;
  seenHashesBySource?: Map<string, ReadonlySet<string>>;
  sourceOverrides?: Record<string, SourceFetcherFn>;
};

async function fetchAllSourcesLegacy(
  names: string[],
  opts: FetchAllSourcesOptions,
): Promise<{ items: OpportunityInput[]; results: SourceResult[] }> {
  const settled = await Promise.allSettled(
    names.map((name) => {
      const fn = opts.sourceOverrides?.[name] ?? SOURCES[name]!;
      const ctx: SourceFetchContext = {
        cursor: opts.checkpoints?.get(name) ?? null,
        budgetMs: SOURCE_TIMEOUT_MS,
        deadlineAt: Date.now() + SOURCE_TIMEOUT_MS,
      };
      return withTimeout(Promise.resolve(fn(ctx)).then(normalizeFetcherOutput), SOURCE_TIMEOUT_MS, name);
    }),
  );
  const items: OpportunityInput[] = [];
  const results: SourceResult[] = settled.map((r, i) => {
    const source = names[i]!;
    if (r.status === "fulfilled") {
      items.push(...r.value.items);
      return {
        source,
        ok: true,
        count: r.value.items.length,
        partial: r.value.partial,
        nextCursor: r.value.nextCursor,
      };
    }
    return {
      source,
      ok: false,
      count: 0,
      error: String(r.reason?.message ?? r.reason),
      nextCursor: opts.checkpoints?.get(source) ?? null,
    };
  });
  return { items, results };
}

export async function fetchAllSources(
  tier: Tier = "all",
  onlySources?: string[],
  opts: FetchAllSourcesOptions = {},
): Promise<{ items: OpportunityInput[]; results: SourceResult[] }> {
  const names = sourceNamesFor(tier, onlySources);
  if (opts.parallel === false) {
    return fetchAllSourcesLegacy(names, opts);
  }

  const routeBudgetMs = opts.routeBudgetMs ?? ROUTE_FETCH_BUDGET_MS;
  const routeDeadlineAt = Date.now() + routeBudgetMs;
  const minStartMs = routeBudgetMs >= 5_000 ? 5_000 : 1;
  const concurrency = opts.concurrency ?? DEFAULT_POOL_CONCURRENCY;

  const perSourceResults = await runWorkerPool(names, concurrency, async (source) => {
    const savedCursor = opts.checkpoints?.get(source) ?? null;
    const remainingMs = routeDeadlineAt - Date.now();
    if (remainingMs < minStartMs) {
      return {
        items: [] as OpportunityInput[],
        result: {
          source,
          ok: true,
          count: 0,
          partial: true,
          nextCursor: savedCursor,
          skippedReason: "route_budget_deferred",
        } satisfies SourceResult,
      };
    }

    const hardTimeoutMs = Math.min(SOURCE_TIMEOUT_MS, remainingMs);
    const cooperativeBudgetMs = Math.max(1, hardTimeoutMs - Math.min(5_000, Math.floor(hardTimeoutMs / 4)));
    const fn: SourceFetcherFn =
      opts.sourceOverrides?.[source] ??
      CHECKPOINT_SOURCES[source as keyof typeof SOURCES] ??
      (() => SOURCES[source]!());

    try {
      const out = await withTimeout(
        Promise.resolve(
          fn({
            cursor: savedCursor,
            budgetMs: cooperativeBudgetMs,
            deadlineAt: Date.now() + cooperativeBudgetMs,
            seenHashes: opts.seenHashesBySource?.get(source),
          }),
        ).then(normalizeFetcherOutput),
        hardTimeoutMs,
        source,
      );
      return {
        items: out.items,
        result: {
          source,
          ok: true,
          count: out.items.length,
          partial: out.partial,
          nextCursor: out.nextCursor,
          skippedReason: out.skippedReason,
          ...(out.seenUrls?.length ? { seenUrls: out.seenUrls } : {}),
        } satisfies SourceResult,
      };
    } catch (err) {
      return {
        items: [] as OpportunityInput[],
        result: {
          source,
          ok: false,
          count: 0,
          error: String((err as Error)?.message ?? err),
          nextCursor: savedCursor,
        } satisfies SourceResult,
      };
    }
  });

  const items: OpportunityInput[] = [];
  const results: SourceResult[] = [];
  for (const entry of perSourceResults) {
    items.push(...entry.items);
    results.push(entry.result);
  }
  return { items, results };
}
