import type { OpportunityInput } from "../types";
import { composeDescription, decodeEntities, factDetails } from "../details";
import { inferOpenToPakistanFromLocation } from "../opportunity-trust";
import { extractTags } from "../skills";
import { isNonTechRole, isTechRole } from "../tech";
import { getJSON } from "./http";
import type { SourceFetchOutput } from "./pool";
import { pastBudget, safeHttpUrl, safeIso, type FetchJson } from "./util";

export type RemoShiftJob = {
  id?: string;
  title?: string;
  company?: string;
  location?: string | null;
  salary?: string | null;
  source?: string | null;
  posted_at?: string | null;
  work_anywhere?: boolean;
  apply_url?: string | null;
  detail_url?: string;
};

export type RemoShiftResponse = {
  meta?: {
    total?: number;
    page?: number;
    per?: number;
    refreshed_hourly?: boolean;
    attribution?: string;
  };
  jobs?: RemoShiftJob[];
};

export type RemoShiftFeedItem = {
  id?: string;
  url?: string;
  title?: string;
  content_text?: string;
  date_published?: string;
  external_url?: string;
  tags?: string[];
  _remoshift?: {
    apply_url?: string;
    source_board?: string;
    company?: string;
    location?: string;
    salary?: string;
  };
};

export type RemoShiftFeedResponse = {
  version?: string;
  title?: string;
  items?: RemoShiftFeedItem[];
};

export function processRemoShiftFeedItem(item: RemoShiftFeedItem): OpportunityInput | null {
  if (!item || !item.title) return null;
  const company = item._remoshift?.company || (item.tags?.[0] ?? "Technology Company");
  let rawTitle = item.title ?? "";
  if (company && rawTitle.endsWith(` (${company})`)) {
    rawTitle = rawTitle.slice(0, -(` (${company})`.length)).trim();
  }
  const job: RemoShiftJob = {
    id: item.id?.split("/").pop() ?? item.url,
    title: rawTitle,
    company,
    location: item._remoshift?.location || (item.tags?.[1] ?? "Remote"),
    salary: item._remoshift?.salary ?? null,
    source: item._remoshift?.source_board || (item.tags?.[2] ?? "RemoShift"),
    posted_at: item.date_published,
    work_anywhere: !item._remoshift?.location || /worldwide|anywhere/i.test(item._remoshift.location),
    apply_url: item._remoshift?.apply_url ?? item.external_url ?? null,
    detail_url: item.url ?? `https://remoshift.com/job/${item.id}`,
  };
  return processRemoShiftJob(job);
}

const DEFAULT_SOURCE_BUDGET_MS = 30_000;
const DEFAULT_MAX_INTERN_PAGES = 6;
const DEFAULT_MAX_JOB_PAGES = 6;

const TECH_INTERN_RE =
  /\b(software|developer|development|engineer|engineering|data|database|scientist|analyst|analytics|machine learning|ai|ml|deep learning|computer vision|nlp|natural language processing|generative ai|genai|llm|full[- ]?stack|frontend|front-end|backend|back-end|web|mobile|ios|android|flutter|react|node|cloud|devops|sre|platform|infrastructure|systems?|network|security|cyber ?security|cyber ?defense|infosec|appsec|secops|devsecops|qa|test|tester|testing|quality assurance|automation|product design|ui|ux|ui\/ux|ux\/ui|interaction design|python|java|c\+\+|golang|rust|typescript|javascript|mern|mean|stack|computer science|informatik|computing|it|tech|technology|code|coding|programmer|programming|azure|aws|gcp|linux|hardware|firmware|embedded|robotics|crypto|web3|blockchain|site reliability|product manager|technical writer|technical solutions|(ai|ml|data|software|computing|cs|tech) (research|researcher)|research (scientist|engineer)|vibe coding|agentic|swe|sde)\b/i;

const INTERN_TITLE_RE =
  /\b(intern|internship|trainee|apprentice|werkstudent|praktikum|working student|stage|fellow|fellowship|co-op|coop)\b/i;

/**
 * Strict filter for tech and engineering internships only.
 * Immediately discards non-tech roles (Sales, Marketing, HR, Recruiting, Business Development, Finance, Legal).
 */
export function isTechInternship(title: string): boolean {
  if (isNonTechRole(title)) {
    // Only keep if it has an explicit engineering/coding title (e.g. "Software Engineer, Marketing Tech")
    return /\b(software|developer|data scientist|ai engineer|machine learning|full[- ]?stack|frontend|backend)\b/i.test(title);
  }
  if (isTechRole(title)) return true;
  return TECH_INTERN_RE.test(title);
}

export type RemoShiftCursor = {
  phase: "intern" | "jobs";
  page: number;
};

export function parseRemoshiftCursor(cursor?: string | null): RemoShiftCursor {
  if (!cursor) return { phase: "intern", page: 1 };
  const jobsMatch = cursor.match(/^jobs?:(\d+)$/);
  if (jobsMatch) {
    const page = Number(jobsMatch[1]);
    return { phase: "jobs", page: Number.isInteger(page) && page >= 1 ? page : 1 };
  }
  const internMatch = cursor.match(/^(?:intern|page):(\d+)$/);
  if (internMatch) {
    const page = Number(internMatch[1]);
    return { phase: "intern", page: Number.isInteger(page) && page >= 1 ? page : 1 };
  }
  return { phase: "intern", page: 1 };
}

export function parsePageCursor(cursor?: string | null): number {
  return parseRemoshiftCursor(cursor).page;
}

function processRemoShiftJob(j: RemoShiftJob): OpportunityInput | null {
  if (!j || !j.title) return null;
  const title = decodeEntities(j.title).trim();
  if (!title) return null;

  const isIntern = INTERN_TITLE_RE.test(title);

  if (isIntern) {
    if (!isTechInternship(title)) return null;
  } else {
    if (!isTechRole(title) || isNonTechRole(title)) return null;
  }

  const jobUrl = safeHttpUrl(j.apply_url) ?? safeHttpUrl(j.detail_url);
  if (!jobUrl) return null;

  const org = decodeEntities(j.company ?? "").trim() || "Technology Company";
  const rawLocation = decodeEntities(j.location ?? "").trim();
  const location = rawLocation || (j.work_anywhere ? "Remote (Worldwide)" : "Remote");
  const openToPakistan = j.work_anywhere ? "yes" : inferOpenToPakistanFromLocation(location);

  const category = isIntern ? "internships" : "jobs";
  const seniority = isIntern
    ? "Entry level"
    : /\b(senior|sr\b|lead|principal|staff|head|director)\b/i.test(title)
      ? "Senior"
      : /\b(junior|jr\b|entry|associate)\b/i.test(title)
        ? "Entry level"
        : "Mid-level";

  const points: string[] = [
    isIntern ? "Remote Internship" : "Remote Tech Job",
    j.work_anywhere ? "Open worldwide" : (location ? `Location: ${location}` : "Remote"),
    j.salary ? `Salary: ${j.salary}` : null,
    j.source ? `Via ${j.source}` : null,
  ].filter((x): x is string => !!x);

  const details = factDetails(points, {
    employment: isIntern ? "Internship" : "Full-time",
    seniority,
    salary: j.salary ?? undefined,
  });

  const description = composeDescription([
    {
      heading: "Overview",
      body: [
        `${isIntern ? "Remote tech internship" : "Remote tech job"} at ${org}.`,
        j.work_anywhere ? "Open to applicants worldwide (work from anywhere)." : `Location constraint: ${location}.`,
        j.source ? `Originally posted on ${j.source}.` : null,
        j.salary ? `Compensation: ${j.salary}.` : null,
        "Apply directly on the employer posting via the link.",
      ].filter((x): x is string => !!x),
    },
    {
      heading: "Eligibility & Details",
      body: [
        isIntern
          ? "Target audience: Students and early-career software/tech applicants."
          : "Target audience: Software engineering and technology professionals.",
        j.work_anywhere ? "Work from anywhere worldwide." : `Eligibility region: ${location}.`,
        `Format: ${isIntern ? "Remote internship" : "Remote job"}.`,
      ],
    },
  ]);

  const externalId = String(j.id ?? jobUrl);
  return {
    source: "remoshift",
    external_id: externalId,
    category,
    title,
    organization: org,
    description,
    url: jobUrl,
    logo_url: null,
    location,
    is_remote: true,
    is_free: true,
    cost_kind: "free_to_apply",
    open_to_pakistan: openToPakistan,
    deadline_state: "rolling",
    reward: j.salary ?? null,
    tags: extractTags(title, location, j.source ?? ""),
    details,
    starts_at: null,
    deadline: null,
    posted_at: safeIso(j.posted_at),
  } satisfies OpportunityInput;
}

export const REMOSHIFT_MCP_INTERN_QUERIES: RemoShiftMcpQuery[] = [
  // Location-independent / worldwide remote roles (100% accessible globally)
  { query: "intern", work_anywhere: true, limit: 25 },
  { query: "internship", work_anywhere: true, limit: 25 },
  { query: "software intern", work_anywhere: true, limit: 25 },
  { query: "engineering intern", work_anywhere: true, limit: 25 },
  { query: "data intern", work_anywhere: true, limit: 25 },
  { query: "ai intern", work_anywhere: true, limit: 25 },
  { query: "web intern", work_anywhere: true, limit: 25 },
  { query: "frontend intern", work_anywhere: true, limit: 25 },
  { query: "backend intern", work_anywhere: true, limit: 25 },
  { query: "design intern", work_anywhere: true, limit: 25 },
  { query: "qa intern", work_anywhere: true, limit: 25 },
  { query: "cloud intern", work_anywhere: true, limit: 25 },

  // Internshala verified remote WFH tech internships
  { source: "Internshala", query: "developer", limit: 25 },
  { source: "Internshala", query: "software", limit: 25 },
  { source: "Internshala", query: "intern", limit: 25 },
  { source: "Internshala", query: "frontend", limit: 25 },
  { source: "Internshala", query: "backend", limit: 25 },
  { source: "Internshala", query: "full stack", limit: 25 },
  { source: "Internshala", query: "data", limit: 25 },
  { source: "Internshala", query: "ai", limit: 25 },
  { source: "Internshala", query: "machine learning", limit: 25 },
  { source: "Internshala", query: "python", limit: 25 },
  { source: "Internshala", query: "web development", limit: 25 },
  { source: "Internshala", query: "react", limit: 25 },
  { source: "Internshala", query: "node", limit: 25 },
  { source: "Internshala", query: "app developer", limit: 25 },
  { source: "Internshala", query: "ui ux", limit: 25 },
  { source: "Internshala", query: "cloud", limit: 25 },
  { source: "Internshala", query: "devops", limit: 25 },
  { source: "Internshala", query: "cyber security", limit: 25 },
  { source: "Internshala", query: "qa testing", limit: 25 },

  // Direct ATS board queries for student internships
  { source: "Greenhouse", query: "intern", limit: 25 },
  { source: "Greenhouse", query: "internship", limit: 25 },
  { source: "Greenhouse", query: "software intern", limit: 25 },
  { source: "Ashby", query: "intern", limit: 25 },
  { source: "Ashby", query: "internship", limit: 25 },
  { source: "Lever", query: "intern", limit: 25 },
  { source: "Lever", query: "internship", limit: 25 },
  { source: "Workday", query: "intern", limit: 25 },
  { source: "Workday", query: "internship", limit: 25 },
  { source: "SmartRecruiters", query: "intern", limit: 25 },
  { source: "Workable", query: "intern", limit: 25 },
  { source: "Teamtailor", query: "intern", limit: 25 },
  { source: "Web3Career", query: "intern", limit: 25 },

  // Category queries across relevance and newest
  { query: "intern", category: "developer", sort: "relevance", limit: 25 },
  { query: "intern", category: "developer", sort: "newest", limit: 25 },
  { query: "internship", category: "developer", sort: "relevance", limit: 25 },
  { query: "internship", category: "developer", sort: "newest", limit: 25 },
  { query: "intern", category: "data science", sort: "relevance", limit: 25 },
  { query: "intern", category: "data science", sort: "newest", limit: 25 },
  { query: "intern", category: "design", sort: "relevance", limit: 25 },
  { query: "intern", category: "design", sort: "newest", limit: 25 },

  // Specific role queries
  { query: "software intern", limit: 25 },
  { query: "software engineer intern", limit: 25 },
  { query: "engineering intern", limit: 25 },
  { query: "frontend intern", limit: 25 },
  { query: "backend intern", limit: 25 },
  { query: "full stack intern", limit: 25 },
  { query: "web developer intern", limit: 25 },
  { query: "data science intern", limit: 25 },
  { query: "data analyst intern", limit: 25 },
  { query: "machine learning intern", limit: 25 },
  { query: "ai intern", limit: 25 },
  { query: "cloud intern", limit: 25 },
  { query: "devops intern", limit: 25 },
  { query: "cybersecurity intern", limit: 25 },
  { query: "qa intern", limit: 25 },
  { query: "mobile intern", limit: 25 },
  { query: "robotics intern", limit: 25 },
  { query: "ui ux intern", limit: 25 },
  { query: "product design intern", limit: 25 },
  { query: "computer science intern", limit: 25 },
  { query: "tech intern", limit: 25 },
];

export const REMOSHIFT_MCP_JOB_QUERIES = [
  { category: "developer", limit: 25, sort: "newest" as const },
  { query: "software engineer", limit: 25, sort: "newest" as const },
  { query: "full stack", limit: 25, sort: "newest" as const },
  { query: "devops", limit: 25, sort: "newest" as const },
  { query: "data engineer", limit: 25, sort: "newest" as const },
];

export type RemoShiftMcpQuery = {
  query?: string;
  category?: string;
  seniority?: string;
  source?: string;
  country?: string;
  tag?: string;
  work_anywhere?: boolean;
  sort?: "relevance" | "newest" | "salary";
  limit?: number;
};

export async function fetchRemoShiftViaMcp(
  opts: {
    fetchFn?: typeof fetch;
    queries?: RemoShiftMcpQuery[];
  } = {},
): Promise<RemoShiftJob[]> {
  const fetchFn = opts.fetchFn ?? fetch;
  const queries = opts.queries ?? [...REMOSHIFT_MCP_INTERN_QUERIES, ...REMOSHIFT_MCP_JOB_QUERIES];
  const allJobs: RemoShiftJob[] = [];
  const seenIds = new Set<string>();

  const CHUNK_SIZE = 8;
  for (let i = 0; i < queries.length; i += CHUNK_SIZE) {
    const chunk = queries.slice(i, i + CHUNK_SIZE);
    await Promise.all(
      chunk.map(async (q) => {
        try {
          const res = await fetchFn("https://remoshift.com/mcp", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Accept: "application/json",
              "User-Agent": "OpportunityHubBot/1.0 (+https://opportunity-hub-taupe.vercel.app/bot)",
            },
            body: JSON.stringify({
              jsonrpc: "2.0",
              id: 1,
              method: "tools/call",
              params: {
                name: "search_jobs",
                arguments: q,
              },
            }),
            signal: AbortSignal.timeout(10_000),
          });
          if (!res.ok) return;
          const data = (await res.json()) as { result?: { content?: Array<{ text?: string }> } };
          const rawText = data?.result?.content?.[0]?.text;
          if (!rawText) return;
          const parsed = JSON.parse(rawText) as { jobs?: RemoShiftJob[] };
          for (const j of parsed.jobs ?? []) {
            if (j.id && !seenIds.has(j.id)) {
              seenIds.add(j.id);
              allJobs.push(j);
            }
          }
        } catch (e) {
          console.warn(`remoshift mcp error: ${(e as Error)?.message}`);
        }
      }),
    );
  }
  return allJobs;
}

/**
 * RemoShift open data API and MCP server (https://remoshift.com/mcp & /api/v1/jobs.open).
 * Aggregates live remote tech jobs and internships from 23 sources including ATS feeds (Ashby, Greenhouse, Workday, etc.).
 * Permitted by robots.txt and open data API terms. Attributed with canonical detail link.
 */
export async function fetchRemoshiftWithCheckpoint(
  opts: {
    fetchJSON?: FetchJson;
    fetchMcp?: () => Promise<RemoShiftJob[]>;
    maxPages?: number;
    cursor?: string | null;
    budgetMs?: number;
    paceMs?: number;
  } = {},
): Promise<SourceFetchOutput> {
  const fetchJSON: FetchJson = opts.fetchJSON ?? ((url) => getJSON(url, undefined, 15_000, 500));
  const maxInternPages = opts.maxPages ?? DEFAULT_MAX_INTERN_PAGES;
  const maxJobPages = opts.maxPages ?? DEFAULT_MAX_JOB_PAGES;
  const budgetMs = opts.budgetMs ?? DEFAULT_SOURCE_BUDGET_MS;
  const paceMs = opts.paceMs ?? 500;
  const cursorInfo = parseRemoshiftCursor(opts.cursor);
  const startedAt = Date.now();

  const out = new Map<string, OpportunityInput>();
  let lastWarning: string | undefined;

  // Primary High-Volume Strategy: RemoShift Official MCP Protocol (No Cloudflare 503, hundreds of tech internships + jobs)
  if (!opts.fetchJSON || opts.fetchMcp) {
    try {
      const mcpJobs = opts.fetchMcp
        ? await opts.fetchMcp()
        : await fetchRemoShiftViaMcp();
      for (const j of mcpJobs) {
        const item = processRemoShiftJob(j);
        if (item) {
          out.set(item.external_id, item);
        }
      }
      if (out.size > 0) {
        return {
          items: [...out.values()],
          nextCursor: null,
          partial: false,
        };
      }
    } catch (mcpErr) {
      lastWarning = (mcpErr as Error)?.message;
      console.warn(`remoshift: mcp strategy failed: ${lastWarning}`);
    }
  }

  let currentPhase = cursorInfo.phase;
  let startPage = cursorInfo.page;

  // Phase 1: Tech & Engineering Internships
  if (currentPhase === "intern") {
    for (let page = startPage; page <= maxInternPages; page++) {
      if (pastBudget(startedAt, budgetMs)) {
        return { items: [...out.values()], nextCursor: `intern:${page}`, partial: true };
      }

      let data: RemoShiftResponse | null = null;
      for (let attempt = 1; attempt <= 2; attempt++) {
        const queryTerm = attempt === 1 ? "internship" : "intern";
        const url = `https://remoshift.com/api/v1/jobs.open?q=${queryTerm}&per=25&page=${page}`;
        try {
          data = (await fetchJSON(url)) as RemoShiftResponse;
          break;
        } catch (e) {
          lastWarning = (e as Error)?.message;
          if (attempt === 1) {
            await new Promise((r) => setTimeout(r, 1_500));
            continue;
          }
          console.warn(`remoshift: intern page ${page} failed: ${lastWarning}`);
        }
      }

      if (!data) {
        // If first page failed, advance to jobs phase instead of stopping empty
        if (page === startPage && out.size === 0) {
          break;
        }
        return { items: [...out.values()], nextCursor: `intern:${page}`, partial: true };
      }

      const jobs = Array.isArray(data?.jobs) ? data.jobs : [];
      if (jobs.length === 0) {
        break;
      }

      for (const j of jobs) {
        const item = processRemoShiftJob(j);
        if (item) {
          out.set(item.external_id, item);
        }
      }

      const total = data?.meta?.total ?? 0;
      if (page * 25 >= total) {
        break;
      }

      if (page < maxInternPages) {
        if (pastBudget(startedAt, budgetMs)) {
          return { items: [...out.values()], nextCursor: `intern:${page + 1}`, partial: true };
        }
        if (paceMs > 0) {
          await new Promise((r) => setTimeout(r, paceMs));
        }
      }
    }

    // Advance to jobs phase
    currentPhase = "jobs";
    startPage = 1;
  }

  // Phase 2: Remote Tech Jobs
  if (currentPhase === "jobs") {
    for (let page = startPage; page <= maxJobPages; page++) {
      if (pastBudget(startedAt, budgetMs)) {
        return { items: [...out.values()], nextCursor: `jobs:${page}`, partial: true };
      }

      let data: RemoShiftResponse | null = null;
      for (let attempt = 1; attempt <= 2; attempt++) {
        const url = attempt === 1
          ? `https://remoshift.com/api/v1/jobs.open?per=25&page=${page}`
          : `https://remoshift.com/api/v1/jobs.open?category=developer&per=25&page=${page}`;
        try {
          data = (await fetchJSON(url)) as RemoShiftResponse;
          break;
        } catch (e) {
          lastWarning = (e as Error)?.message;
          if (attempt === 1) {
            await new Promise((r) => setTimeout(r, 1_500));
            continue;
          }
          console.warn(`remoshift: jobs page ${page} failed: ${lastWarning}`);
        }
      }

      if (!data) {
        if (out.size > 0) {
          return { items: [...out.values()], nextCursor: `jobs:${page}`, partial: true };
        }
        break;
      }

      const jobs = Array.isArray(data?.jobs) ? data.jobs : [];
      if (jobs.length === 0) {
        break;
      }

      for (const j of jobs) {
        const item = processRemoShiftJob(j);
        if (item) {
          out.set(item.external_id, item);
        }
      }

      const total = data?.meta?.total ?? 0;
      if (page * 25 >= total) {
        break;
      }

      if (page < maxJobPages) {
        if (pastBudget(startedAt, budgetMs)) {
          return { items: [...out.values()], nextCursor: `jobs:${page + 1}`, partial: true };
        }
        if (paceMs > 0) {
          await new Promise((r) => setTimeout(r, paceMs));
        }
      }
    }
  }

  // Phase 3: Resilient fallback to static feed.json if API search failed or returned 0
  if (out.size === 0) {
    try {
      const feed = (await fetchJSON("https://remoshift.com/feed.json")) as RemoShiftFeedResponse;
      const feedItems = Array.isArray(feed?.items) ? feed.items : [];
      for (const f of feedItems) {
        const item = processRemoShiftFeedItem(f);
        if (item) {
          out.set(item.external_id, item);
        }
      }
      if (out.size > 0) {
        return {
          items: [...out.values()],
          nextCursor: null,
          partial: false,
          skippedReason: `api_fallback_to_feed: ${lastWarning || "api returned 0"}`,
        };
      }
    } catch (feedErr) {
      console.warn(`remoshift: feed fallback failed: ${(feedErr as Error)?.message}`);
    }
  }

  return {
    items: [...out.values()],
    nextCursor: null,
    partial: false,
    ...(lastWarning && out.size === 0 ? { skippedReason: lastWarning } : {}),
  };
}

export async function fetchRemoshift(
  opts: { fetchJSON?: FetchJson; maxPages?: number; cursor?: string | null; budgetMs?: number; paceMs?: number } = {},
): Promise<OpportunityInput[]> {
  const res = await fetchRemoshiftWithCheckpoint(opts);
  return res.items;
}
