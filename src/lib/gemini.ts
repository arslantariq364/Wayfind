import "server-only";
import { GoogleGenAI } from "@google/genai";
import {
  OPPORTUNITY_BATCH_JSON_SCHEMA,
  OPPORTUNITY_JSON_SCHEMA,
  parseStructuredDescription,
  type EnrichableInput,
  type StructuredOpportunityPayload,
} from "./opportunity-schema";
import { ALL_TAGS } from "./skills";
import { NOT_A_RESUME_HEADLINE, type Opportunity, type Profile, type ResumeAnalysis } from "./types";

// Active 3.x models first (2.5 models return 404 on newer API keys).
// Each attempt gets its own time limit so one hung or rate-limited model never blocks the request.
const MODELS = [
  process.env.GEMINI_MODEL,
  "gemini-3.1-flash-lite",
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
  "gemini-3.6-flash",
  "gemini-3.7-flash",
  "gemini-3.8-flash",
  "gemini-omni-flash-preview",
].filter(
  (m, i, a): m is string => !!m && a.indexOf(m) === i,
);

const PER_MODEL_MS = 12_000;
const TOTAL_BUDGET_MS = 65_000;
const RETRY_DELAY_MS = 1_200;
/** If the first key hasn't answered by now, fire the same request on a second key; first answer wins. */
const HEDGE_AFTER_MS = 5_000;
/** Model-specific rate limit / quota cooldown on a key (429 quotas in Gemini are per-model). */
const RATE_LIMIT_COOLDOWN_MS = 25_000;
/** Key rejected globally (invalid key / 401 / 403): rest it across all models. */
const REJECTED_COOLDOWN_MS = 10 * 60_000;

// ---------------------------------------------------------------------------
// Key pool: GEMINI_API_KEY plus any extra keys in GEMINI_API_KEYS (comma or
// whitespace separated). Rate limits (429) are tracked per (key, model) so a
// 429 on one model immediately falls through to the next model on the same key.
// ---------------------------------------------------------------------------
type PooledKey = {
  id: number;
  client: GoogleGenAI;
  until: number;
  modelUntil: Map<string, number>;
  inflight: number;
};

let pool: PooledKey[] | null = null;
let cursor = 0;

export const GEMINI_MODELS = MODELS;

export function hasGeminiConfigured(): boolean {
  const keys = [process.env.GEMINI_API_KEY, ...(process.env.GEMINI_API_KEYS ?? "").split(/[\s,]+/)]
    .map((k) => k?.trim())
    .filter((k): k is string => !!k);
  return keys.length > 0;
}

export function getGeminiApiKeys(): string[] {
  const keys = [process.env.GEMINI_API_KEY, ...(process.env.GEMINI_API_KEYS ?? "").split(/[\s,]+/)]
    .map((k) => k?.trim())
    .filter((k, i, a): k is string => !!k && a.indexOf(k) === i);
  if (!keys.length) throw new Error("GEMINI_API_KEY is not set");
  return keys;
}

function keyPool(): PooledKey[] {
  if (pool) return pool;
  const keys = getGeminiApiKeys();
  pool = keys.map((apiKey, id) => ({
    id: id + 1,
    client: new GoogleGenAI({ apiKey }),
    until: 0,
    modelUntil: new Map<string, number>(),
    inflight: 0,
  }));
  return pool;
}

/** Next usable key for `model`: round-robin start, least in-flight wins, per-model cooling keys skipped. */
function pickKey(model: string, exclude: Set<PooledKey>): PooledKey | null {
  const keys = keyPool();
  const now = Date.now();
  const start = cursor++ % keys.length;
  let best: PooledKey | null = null;
  for (let n = 0; n < keys.length; n++) {
    const k = keys[(start + n) % keys.length];
    const mUntil = k.modelUntil.get(model) ?? 0;
    if (k.until > now || mUntil > now || exclude.has(k)) continue;
    if (!best || k.inflight < best.inflight) best = k;
  }
  return best;
}

type Failure = "key" | "model" | "fatal";

/** Is this a problem with the key (try another key), the model (try another model), or the request? */
function classify(err: unknown): Failure {
  const msg = String(err);
  if (/permission_denied|unauthenticated|api[_ ]?key|\b40[13]\b/i.test(msg)) {
    return "key";
  }
  if (
    /429|quota|exhausted|rate limit|too many requests|free tier|billing|not found|404|no longer available|not supported|unavailable|high demand|overloaded|\b50[03]\b|internal|abort|timeout|timed out|empty response|json/i.test(
      msg,
    )
  ) {
    return "model";
  }
  return "fatal";
}

function coolDown(key: PooledKey, model: string, err: unknown) {
  const msg = String(err);
  const rateLimited = /429|quota|exhausted|rate limit|too many requests|free tier|billing/i.test(msg);
  if (rateLimited) {
    key.modelUntil.set(model, Date.now() + RATE_LIMIT_COOLDOWN_MS);
    console.warn(`gemini key #${key.id} rate-limited on ${model}; trying next model`);
  } else {
    key.until = Date.now() + REJECTED_COOLDOWN_MS;
    console.warn(`gemini key #${key.id} rejected; resting it`);
  }
}

type Call<T> = (client: GoogleGenAI, signal: AbortSignal) => Promise<T>;

/**
 * Run one model on the pool. Starts on one key and, if it is slow, hedges onto a
 * second key; the first success wins and the loser is aborted. Key-level failures
 * rest that key and move on to another key; model-level failures (including per-model 429s)
 * try another key if one exists, otherwise throw so the caller tries the next model.
 */
async function runOnPool<T>(model: string, call: Call<T>, timeoutMs: number): Promise<T> {
  const tried = new Set<PooledKey>();
  let lastErr: unknown;
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline - 1_000) {
    const first = pickKey(model, tried);
    if (!first) break;
    tried.add(first);

    try {
      return await new Promise<T>((resolve, reject) => {
        const controllers: AbortController[] = [];
        let running = 0;
        let settled = false;
        let modelErr: unknown = null;
        let keyErr: unknown = null;

        const finish = () => {
          if (settled || running > 0) return;
          settled = true;
          clearTimeout(hedgeTimer);
          reject(modelErr ?? keyErr);
        };

        const launch = (key: PooledKey) => {
          const ctrl = new AbortController();
          controllers.push(ctrl);
          const timer = setTimeout(() => ctrl.abort(new Error("timeout")), Math.max(1_000, deadline - Date.now()));
          running++;
          key.inflight++;
          call(key.client, ctrl.signal)
            .then((value) => {
              if (settled) return;
              settled = true;
              clearTimeout(hedgeTimer);
              controllers.forEach((c) => c !== ctrl && c.abort(new Error("hedge lost")));
              resolve(value);
            })
            .catch((err) => {
              if (settled) return;
              const kind = classify(err);
              console.warn(`gemini ${model} on key #${key.id} failed:`, String(err).slice(0, 160));
              if (kind === "key") {
                coolDown(key, model, err);
                keyErr = err;
              } else if (kind === "model") {
                if (/429|quota|exhausted|rate limit|too many requests/i.test(String(err))) {
                  coolDown(key, model, err);
                }
                modelErr = err;
              } else {
                settled = true;
                clearTimeout(hedgeTimer);
                controllers.forEach((c) => c.abort(new Error("cancelled")));
                reject(err);
              }
            })
            .finally(() => {
              clearTimeout(timer);
              key.inflight--;
              running--;
              finish();
            });
        };

        launch(first);
        const hedgeTimer = setTimeout(() => {
          if (settled) return;
          const second = pickKey(model, tried);
          if (!second) return;
          tried.add(second);
          launch(second);
        }, HEDGE_AFTER_MS);
      });
    } catch (err) {
      lastErr = err;
      const isRateLimit = /429|quota|exhausted|rate limit|too many requests/i.test(String(err));
      if (classify(err) !== "key" && !isRateLimit) throw err;
    }
  }
  throw lastErr ?? new Error(`All keys busy or cooling down for model ${model}`);
}

type Part = { text: string };

async function generateJSON<T>(parts: Part[], schema: object, system: string): Promise<T> {
  const deadline = Date.now() + TOTAL_BUDGET_MS;
  let lastErr: unknown;

  for (let pass = 0; pass < 2; pass++) {
    if (pass > 0) {
      if (deadline - Date.now() < RETRY_DELAY_MS + 3_000) break;
      await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
    }
    let sawTransient = false;
    for (const model of MODELS) {
      const remaining = deadline - Date.now();
      if (remaining < 3_000) break;
      try {
        return await runOnPool(
          model,
          async (ai, signal) => {
            const res = await ai.models.generateContent({
              model,
              contents: [{ role: "user", parts }],
              config: {
                systemInstruction: system,
                responseMimeType: "application/json",
                responseJsonSchema: schema,
                temperature: 0.2,
                abortSignal: signal,
              },
            });
            if (!res.text) throw new Error("Empty response from Gemini");
            return JSON.parse(res.text) as T;
          },
          Math.min(PER_MODEL_MS, remaining),
        );
      } catch (err) {
        lastErr = err;
        const kind = classify(err);
        if (kind === "fatal") throw err;
        if (/unavailable|high demand|overloaded|503|429|timeout|timed out|abort|quota|exhausted/i.test(String(err))) {
          sawTransient = true;
        }
        // Model missing, busy, slow or every key rate-limited: fall through to the next model.
      }
    }
    if (!sawTransient) break;
  }
  throw lastErr ?? new Error("Gemini did not respond in time");
}

export type SkillGapAnalysisInput = {
  skills: string[];
  interests?: string[];
  goal?: string | null;
  user_type?: "student" | "professional";
  current_level?: string | null;
  education?: string | null;
};

const GOAL_FIELD_RULES: Array<{
  pattern: RegExp;
  relatedSkills: string[];
  basicGaps: string[];
  nextGaps: string[];
}> = [
  {
    pattern: /\b(ai|artificial intelligence|machine learning|ml\b|deep learning|llm|genai|generative ai|nlp|computer vision|neural)\b/i,
    relatedSkills: [
      "python", "machine learning", "deep learning", "pytorch", "tensorflow", "scikit", "scikit-learn",
      "pandas", "numpy", "llm", "llms", "langchain", "langgraph", "rag", "nlp", "computer vision", "ai", "genai", "data science",
    ],
    basicGaps: ["python", "machine learning", "ai", "data science", "pandas", "sql"],
    nextGaps: ["machine learning", "deep learning", "pytorch", "llm", "ai", "docker", "aws", "cloud", "sql"],
  },
  {
    pattern: /\b(data scien\w*|data analy\w*|data engineer\w*|big data|analytics|business intelligence|etl|tableau|power bi)\b/i,
    relatedSkills: [
      "python", "sql", "pandas", "numpy", "data science", "data engineering", "tableau", "power bi", "scikit", "scikit-learn", "spark",
    ],
    basicGaps: ["python", "sql", "data science", "pandas", "machine learning"],
    nextGaps: ["sql", "machine learning", "data engineering", "python", "aws", "cloud", "docker"],
  },
  {
    pattern: /\b(cloud|aws|azure|gcp|devops|kubernetes|k8s|docker|sre|site reliability|infrastructure|terraform|ci\/cd)\b/i,
    relatedSkills: ["aws", "gcp", "azure", "cloud", "docker", "kubernetes", "devops", "terraform", "ci/cd", "linux"],
    basicGaps: ["cloud", "aws", "linux", "docker", "devops", "ci/cd"],
    nextGaps: ["aws", "docker", "kubernetes", "terraform", "ci/cd", "cloud", "devops", "system design"],
  },
  {
    pattern: /\b(cyber\s*security|security|infosec|penetration|pentest\w*|ethical hack\w*|ctf|soc\b|network security|cyber)\b/i,
    relatedSkills: ["security", "cybersecurity", "linux", "network security", "owasp"],
    basicGaps: ["security", "linux", "python", "cloud", "aws"],
    nextGaps: ["security", "linux", "cloud", "aws", "docker", "devops", "python"],
  },
  {
    pattern: /\b(mobile|flutter|react native|android|ios|kotlin|swift|app develop\w*)\b/i,
    relatedSkills: ["flutter", "react native", "android", "ios", "kotlin", "swift", "mobile"],
    basicGaps: ["flutter", "react native", "mobile", "javascript", "typescript", "git"],
    nextGaps: ["typescript", "rest api", "firebase", "ci/cd", "testing", "cloud", "aws"],
  },
  {
    pattern: /\b(front[\s-]?end|web develop\w*|react|next\.?js|ui\/ux|web app|ui engineer)\b/i,
    relatedSkills: ["html", "css", "javascript", "typescript", "react", "nextjs", "next.js", "vue", "angular", "tailwind", "tailwind css", "frontend"],
    basicGaps: ["html", "css", "javascript", "react", "frontend", "git"],
    nextGaps: ["typescript", "react", "nextjs", "node", "sql", "testing", "docker", "aws", "cloud"],
  },
  {
    pattern: /\b(full[\s-]?stack|back[\s-]?end|software engineer\w*|software develop\w*|api|microservices|system design|distributed systems)\b/i,
    relatedSkills: [
      "javascript", "typescript", "python", "java", "go", "c++", "c#", "node", "node.js", "react", "nextjs", "next.js",
      "django", "flask", "fastapi", "spring", "sql", "postgresql", "mongodb", "docker", "git", "backend", "fullstack", "html", "css",
    ],
    basicGaps: ["python", "javascript", "sql", "git", "html", "css", "backend"],
    nextGaps: ["sql", "docker", "aws", "cloud", "kubernetes", "ci/cd", "system design", "typescript", "testing"],
  },
];

/**
 * Deterministic goal-first fallback for missing skills (`gaps`).
 * If the user is new to their goal or their existing skills are unrelated to their goal,
 * returns basic/foundational skills for that goal; if their skills are already related,
 * returns the next missing skills for that goal.
 */
export function analyzeSkillGapsFallback(input: SkillGapAnalysisInput): string[] {
  const known = new Set(
    (input.skills ?? [])
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
  const out: string[] = [];
  const add = (raw: string) => {
    const s = raw.trim().toLowerCase();
    if (!s || known.has(s) || out.includes(s)) return;
    out.push(s);
  };

  const goalText = [input.goal ?? "", ...(input.interests ?? [])].join(" ").trim();
  const matchedGoalRules = goalText
    ? GOAL_FIELD_RULES.filter((r) => r.pattern.test(goalText))
    : [];

  if (matchedGoalRules.length > 0) {
    for (const rule of matchedGoalRules) {
      const relatedCount = rule.relatedSkills.filter((s) => known.has(s)).length;
      // If user is new or their existing skills are unrelated to this goal field (< 2 related skills),
      // give basic/foundational skills for that goal; otherwise give the next missing skills.
      const candidates = relatedCount < 2 ? rule.basicGaps : rule.nextGaps;
      for (const item of candidates) {
        add(item);
      }
    }
    for (const interest of input.interests ?? []) {
      add(interest);
    }
    return out.slice(0, 10);
  }

  // No specific goal pattern matched: include unlearned interests first
  for (const interest of input.interests ?? []) {
    add(interest);
  }

  // If user has almost no skills at all, give foundational coding skills
  if (known.size === 0) {
    for (const basic of ["python", "javascript", "sql", "git", "html", "css"]) {
      add(basic);
    }
    return out.slice(0, 10);
  }

  // Otherwise check which field their existing skills belong to and suggest next skills
  for (const rule of GOAL_FIELD_RULES) {
    const relatedCount = rule.relatedSkills.filter((s) => known.has(s)).length;
    if (relatedCount > 0) {
      const candidates = relatedCount < 2 ? rule.basicGaps : rule.nextGaps;
      for (const item of candidates) {
        add(item);
      }
    }
  }

  return out.slice(0, 10);
}

/**
 * Deterministic fallback CV parser used only if every Gemini model is temporarily
 * unreachable or rate-limited (429/503), so CV uploads never fail with a 500/502 error.
 */
function analyzeResumeFallback(text: string, userGoal?: string): ResumeAnalysis {
  const clean = text.replace(/\r\n/g, "\n").trim();
  const low = clean.toLowerCase();

  // Step 1: Detect whether this is a real CV/resume
  const cvSignals = [
    /\b(education|university|bachelor|master|b\.?s\.?|m\.?s\.?|b\.?e\.?|degree|cgpa|gpa|undergraduate|graduate)\b/i,
    /\b(experience|intern|internship|engineer|developer|researcher|analyst|projects?|work history|employment)\b/i,
    /\b(skills|technologies|tools|languages|frameworks|certifications|achievements)\b/i,
    /\b([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}|github\.com|linkedin\.com|\+?\d[\d\s()-]{8,})\b/i,
  ];
  const matchedSignals = cvSignals.filter((re) => re.test(clean)).length;
  if (matchedSignals < 2) {
    return {
      is_resume: false,
      headline: NOT_A_RESUME_HEADLINE,
      full_name: "",
      user_type: "student",
      current_level: "",
      education: "",
      university: "",
      location: "",
      country: "",
      goal: "",
      experience_years: 0,
      skills: [],
      interests: [],
    };
  }

  // Extract full_name from first non-empty line that looks like a person's name
  const lines = clean
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  let fullName = "";
  for (const line of lines.slice(0, 8)) {
    const candidate = line.split(/[|•·,—–-]/)[0]?.trim() ?? "";
    if (
      /^[A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z.]+){1,3}$/.test(candidate) &&
      !/\b(resume|curriculum|vitae|education|experience|skills|projects|profile|contact)\b/i.test(candidate)
    ) {
      fullName = candidate;
      break;
    }
  }

  // Extract skills against ALL_TAGS + common tech keywords
  const EXTRA_SKILLS = [
    "python", "javascript", "typescript", "react", "next.js", "node.js", "fastapi", "django", "flask",
    "langchain", "langgraph", "pytorch", "tensorflow", "scikit-learn", "pandas", "numpy", "opencv",
    "sql", "postgresql", "mysql", "mongodb", "redis", "supabase", "firebase", "graphql", "rest apis",
    "docker", "kubernetes", "aws", "gcp", "azure", "linux", "git", "ci/cd", "tailwind css", "html", "css",
    "c++", "c#", "java", "go", "rust", "kotlin", "swift", "flutter", "react native", "figma", "rag", "llms",
    "machine learning", "deep learning", "nlp", "computer vision", "data science", "system design", "n8n",
  ];
  const skillPool = [...new Set([...ALL_TAGS, ...EXTRA_SKILLS].map((s) => s.toLowerCase()))];
  const skills = skillPool.filter((skill) => {
    const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, "i").test(low);
  });

  // Extract interest fields from evidence & projects
  const INTEREST_MAP: Array<[string, RegExp]> = [
    ["ai engineering", /\b(llm|langchain|langgraph|rag|agent|genai|generative ai|openai|gemini)\b/i],
    ["machine learning", /\b(machine learning|deep learning|pytorch|tensorflow|scikit-learn|neural|model training)\b/i],
    ["backend development", /\b(fastapi|django|flask|express|backend|rest api|microservice|postgresql|redis)\b/i],
    ["web development", /\b(react|next\.?js|frontend|full[\s-]?stack|tailwind|typescript|web app)\b/i],
    ["mobile development", /\b(flutter|react native|android|ios|kotlin|swift|mobile app)\b/i],
    ["cloud & devops", /\b(docker|kubernetes|aws|gcp|azure|ci\/cd|devops|terraform)\b/i],
    ["data science", /\b(data science|pandas|numpy|analytics|data pipeline|etl|tableau|power bi)\b/i],
    ["cybersecurity", /\b(security|cyber|ctf|penetration|owasp|encryption)\b/i],
    ["research", /\b(research|publication|paper|thesis|ieee|acm|lab)\b/i],
  ];
  const interests = INTEREST_MAP.filter(([, re]) => re.test(clean)).map(([label]) => label);

  // University
  const uniMatch =
    clean.match(
      /\b(FAST[\s-]*NUCES|NUST|LUMS|GIKI|COMSATS|UET|NED|IBA|PUCIT|PIEAS|ITU|Bahria University|Air University|Habib University|Aga Khan University|[A-Z][A-Za-z&,\s]{3,50}\b(?:University|Institute of Technology|Institute|College))\b/,
    ) ?? null;
  const university = uniMatch ? uniMatch[1]!.trim() : "";

  // Degree & year calculation relative to today
  const currentYear = new Date().getFullYear();
  const currentMonth = new Date().getMonth() + 1;
  const degMatch =
    clean.match(
      /\b((?:BS|B\.S\.|BSc|B\.E\.|BE|Bachelor(?: of Science| of Engineering)?|MS|M\.S\.|MSc|Master(?: of Science)?|PhD)\s+(?:in\s+)?[A-Za-z &/]{3,40})/i,
    ) ?? null;
  const rawDegree = degMatch ? degMatch[1]!.replace(/\s+/g, " ").trim() : "";

  let yearSuffix = "";
  let isStudent = /\b(undergraduate|student|expected|present|current)\b/i.test(clean);
  const rangeMatch = clean.match(/\b(20\d{2})\s*[-–—to]+\s*(20\d{2}|present|current|expected)\b/i);
  if (rangeMatch) {
    const startYr = Number(rangeMatch[1]);
    const endToken = rangeMatch[2]!.toLowerCase();
    const endYr = /20\d{2}/.test(endToken) ? Number(endToken) : currentYear + 1;
    if (endYr >= currentYear) {
      isStudent = true;
      const studyYear = Math.max(1, Math.min(4, currentYear - startYr + (currentMonth >= 8 ? 1 : 0)));
      const ord = studyYear === 1 ? "1st" : studyYear === 2 ? "2nd" : studyYear === 3 ? "3rd" : "4th";
      yearSuffix = `(${ord} Year)`;
    } else {
      yearSuffix = `(Graduated ${endYr})`;
    }
  }
  const education = [rawDegree || (university ? "Undergraduate Degree" : ""), yearSuffix].filter(Boolean).join(" ");

  // Location & country
  const PAK_CITIES = ["Islamabad", "Lahore", "Karachi", "Rawalpindi", "Peshawar", "Faisalabad", "Multan", "Quetta", "Abbottabad", "Taxila", "Topi"];
  const foundCity = PAK_CITIES.find((c) => new RegExp(`\\b${c}\\b`, "i").test(clean)) ?? "";
  const hasPakistan = /\bpakistan\b/i.test(clean) || Boolean(foundCity);
  const location = foundCity;
  const country = hasPakistan ? "Pakistan" : "";

  // Experience years
  const expYears = isStudent ? (/\b(intern|internship)\b/i.test(clean) ? 0.5 : 0) : 1;

  // Goal
  const topDomains = interests.slice(0, 2).join(" and ") || "software engineering";
  const topSkills = skills.slice(0, 3).join(", ");
  const goal =
    userGoal?.trim() ||
    (topSkills
      ? `Seeking ${isStudent ? "an internship or research opportunity" : "a role"} in ${topDomains} leveraging ${topSkills}.`
      : `Seeking ${isStudent ? "an internship or growth opportunity" : "a professional role"} in ${topDomains}.`);

  const gaps = analyzeSkillGapsFallback({
    skills,
    interests,
    goal,
    user_type: isStudent ? "student" : "professional",
    education,
  });

  return {
    is_resume: true,
    headline: "",
    full_name: fullName,
    user_type: isStudent ? "student" : "professional",
    current_level: "",
    education,
    university,
    location,
    country,
    goal,
    experience_years: expYears,
    skills,
    interests,
    gaps,
  };
}
const str = { type: "string" };
const strArr = { type: "array", items: str };

const RESUME_SCHEMA = {
  type: "object",
  properties: {
    is_resume: { type: "boolean" },
    headline: str,
    full_name: str,
    user_type: { type: "string", enum: ["student", "professional"] },
    skills: strArr,
    interests: strArr,
    goal: str,
    education: str,
    university: str,
    location: str,
    country: str,
    experience_years: { type: "number" },
    gaps: strArr,
  },
  required: [
    "is_resume",
    "headline",
    "full_name",
    "user_type",
    "skills",
    "interests",
    "goal",
    "education",
    "university",
    "location",
    "country",
    "experience_years",
    "gaps",
  ],
};

function cleanLowerList(arr: unknown): string[] {
  if (!Array.isArray(arr)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of arr) {
    if (typeof item !== "string") continue;
    const v = item.trim().toLowerCase();
    if (!v || seen.has(v)) continue;
    seen.add(v);
    out.push(v);
  }
  return out;
}

export async function analyzeResume(text: string, userGoal?: string): Promise<ResumeAnalysis> {
  const today = new Date().toISOString().slice(0, 10);
  const goalBlock = userGoal?.trim() ? `\nUSER GOAL:\n${userGoal.trim().slice(0, 1000)}` : "";
  const parts: Part[] = [{ text: `DOCUMENT:\n${text.slice(0, 60_000)}${goalBlock}` }];

  const systemInstruction = [
    `Expert CV analyst. Today: ${today}.`,
    `If NOT a real CV/resume: set is_resume=false, headline="${NOT_A_RESUME_HEADLINE}", and all other fields to "", 0, or [].`,
    'If real CV/resume: set is_resume=true, headline="", analyze the full CV (summary, projects, experience, education), and return JSON only:',
    '- full_name: verbatim name or "".',
    '- user_type: "student" or "professional".',
    "1) skills: all evidenced concrete skills (lowercase).",
    "2) interests: evidenced interest fields from CV/projects, no guesses (lowercase).",
    "3) goal: 1 concise line predicting what they want to do/become.",
    '4) education: degree/program + current year vs today (e.g. "BS CS (4th Year)" or "Graduated 2025").',
    '5) university: verbatim name or "".',
    '6) location, country: city and country or "".',
    "7) experience_years: total years from dates (0 if none, decimals ok).",
    "8) gaps: missing skills/tools/topics NOT on the CV needed for their goal (for course matching). If user is new or their current skills are unrelated to their goal, give basic/foundational skills for that goal; if related, give the next missing skills for that goal. Short canonical lowercase names (specific tools + broader topics, e.g. aws, cloud; no filler), never repeating skills.",
  ].join("\n");

  let result: ResumeAnalysis;
  try {
    result = await generateJSON<ResumeAnalysis>(parts, RESUME_SCHEMA, systemInstruction);
  } catch (err) {
    console.warn("All Gemini models rate-limited or unavailable for CV analysis; using deterministic CV parser fallback:", String(err).slice(0, 180));
    return analyzeResumeFallback(text, userGoal);
  }

  if (result.is_resume === false || /^not a resume/i.test(result.headline?.trim() ?? "")) {
    return {
      is_resume: false,
      headline: NOT_A_RESUME_HEADLINE,
      full_name: "",
      user_type: "student",
      current_level: "",
      education: "",
      university: "",
      location: "",
      country: "",
      goal: "",
      experience_years: 0,
      skills: [],
      interests: [],
      gaps: [],
    };
  }

  const skills = cleanLowerList(result.skills);
  const skillSet = new Set(skills);
  const rawGaps = cleanLowerList(result.gaps).filter((g) => !skillSet.has(g));
  const finalGoal = result.goal?.trim() || userGoal?.trim() || "";
  const interests = cleanLowerList(result.interests);
  const gaps =
    rawGaps.length > 0
      ? rawGaps
      : analyzeSkillGapsFallback({
          skills,
          interests,
          goal: finalGoal,
          user_type: result.user_type === "professional" ? "professional" : "student",
          education: result.education?.trim() ?? "",
        });

  return {
    is_resume: true,
    headline: "",
    full_name: result.full_name?.trim() ?? "",
    user_type: result.user_type === "professional" ? "professional" : "student",
    current_level: "",
    education: result.education?.trim() ?? "",
    university: result.university?.trim() ?? "",
    location: result.location?.trim() ?? "",
    country: result.country?.trim() ?? "",
    goal: finalGoal,
    experience_years:
      typeof result.experience_years === "number" && Number.isFinite(result.experience_years)
        ? Math.max(0, Math.round(result.experience_years * 10) / 10)
        : 0,
    skills,
    interests,
    gaps,
  };
}

const SKILL_GAPS_SCHEMA = {
  type: "object",
  properties: {
    gaps: strArr,
  },
  required: ["gaps"],
};

/**
 * Analyzes a user's manual skills, interests, and goal with Gemini to produce
 * missing skills (`gaps`) for course recommendations. Falls back deterministically
 * if Gemini is unconfigured or unreachable.
 */
export async function analyzeSkillGaps(input: SkillGapAnalysisInput): Promise<string[]> {
  const skills = cleanLowerList(input.skills ?? []);
  const interests = cleanLowerList(input.interests ?? []);
  const goal = input.goal?.trim() ?? "";
  const skillSet = new Set(skills);

  if (skills.length === 0 && interests.length === 0 && !goal) {
    return [];
  }

  if (!hasGeminiConfigured()) {
    return analyzeSkillGapsFallback({ ...input, skills, interests, goal });
  }

  const parts: Part[] = [
    {
      text: JSON.stringify({
        user_type: input.user_type ?? "student",
        current_level: input.current_level ?? "",
        education: input.education ?? "",
        skills,
        interests,
        goal,
      }),
    },
  ];

  const systemInstruction = [
    "Given the user's skills, interests, level, and goal, return JSON with `gaps`: missing skills/tools/topics needed for their goal (for course matching).",
    "If the user is new to their goal or their current skills are unrelated to their goal, give basic/foundational skills for that goal.",
    "If their current skills are already related to their goal, give the next missing skills they need to reach their goal.",
    "Use short canonical lowercase names (specific tools + broader topics, e.g. python, machine learning, aws, cloud; no filler). Never repeat existing skills.",
  ].join("\n");

  try {
    const res = await generateJSON<{ gaps: string[] }>(parts, SKILL_GAPS_SCHEMA, systemInstruction);
    const gaps = cleanLowerList(res.gaps).filter((g) => !skillSet.has(g));
    if (gaps.length > 0) return gaps;
  } catch (err) {
    console.warn("Gemini skill-gap analysis unavailable; using deterministic goal-first fallback:", String(err).slice(0, 180));
  }

  return analyzeSkillGapsFallback({ ...input, skills, interests, goal });
}

function cleanStringList(arr: unknown): string[] {
  if (!Array.isArray(arr)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of arr) {
    if (typeof item !== "string") continue;
    const v = item.trim();
    const key = v.toLowerCase();
    if (!v || seen.has(key)) continue;
    seen.add(key);
    out.push(v);
  }
  return out;
}

export type Insight = {
  fit_summary: string;
  strengths: string[];
  gaps: string[];
  tips: string[];
  weaknesses?: string[];
  recommendations?: string[];
};

const COURSE_INSIGHT_SCHEMA = {
  type: "object",
  properties: {
    strengths: { ...strArr, description: "Direct candidate strengths and prerequisite readiness they have for this course" },
    weaknesses: { ...strArr, description: "Missing prerequisites and skill gaps vs. this course" },
    recommendations: { ...strArr, description: "Actionable roadmap on what to learn to bridge gaps and achieve their goal" },
  },
  required: ["strengths", "weaknesses", "recommendations"],
};

const INSIGHT_SCHEMA = {
  type: "object",
  properties: {
    fit_summary: { type: "string", description: "2 sentences on how well this fits, addressed to the user" },
    strengths: { ...strArr, description: "Up to 3 things in their profile that make them a good fit" },
    gaps: { ...strArr, description: "Up to 3 gaps vs. this opportunity" },
    tips: { ...strArr, description: "3 concrete next steps to apply or stand out" },
  },
  required: ["fit_summary", "strengths", "gaps", "tips"],
};

export type ChatMessage = { role: "user" | "assistant"; content: string };

type ContentTurn = { role: "user" | "model"; parts: Part[] };

function buildChatPrompt({
  profile,
  opportunity,
  topMatches,
  messages,
}: {
  profile: Profile;
  opportunity?: (Opportunity & { score?: number; reasons?: string[] }) | null;
  topMatches?: Array<
    Pick<Opportunity, "title" | "organization" | "category" | "location" | "is_remote" | "reward" | "deadline" | "tags"> & {
      score: number;
    }
  >;
  messages: ChatMessage[];
}) {
  const userProfile = {
    full_name: profile.full_name,
    user_type: profile.user_type,
    headline: profile.headline,
    current_level: profile.current_level,
    education: profile.education,
    location: profile.location,
    country: profile.country,
    open_to_remote: profile.open_to_remote,
    goals: profile.goals,
    skills: profile.skills,
    interests: profile.interests,
    preferred_categories: profile.preferred_categories,
    experience: profile.experience,
    resume_summary: profile.resume_summary,
    ai_strengths: profile.ai_profile?.strengths ?? [],
    ai_gaps: profile.ai_profile?.gaps ?? [],
  };

  const contextBlocks = [`USER PROFILE:\n${JSON.stringify(userProfile)}`];

  if (opportunity) {
    const structured = parseStructuredDescription(opportunity.description);
    const oppDetails = {
      category: opportunity.category,
      title: opportunity.title,
      organization: opportunity.organization,
      location: opportunity.location,
      is_remote: opportunity.is_remote,
      is_free: opportunity.is_free,
      reward: opportunity.reward,
      starts_at: opportunity.starts_at,
      deadline: opportunity.deadline,
      tags: opportunity.tags,
      url: opportunity.url,
      match_score: opportunity.score ?? null,
      match_reasons: opportunity.reasons ?? [],
      ...(structured
        ? { structured_details: structured }
        : { description: opportunity.description?.slice(0, 4000) ?? "" }),
    };
    contextBlocks.push(`SELECTED OPPORTUNITY (FULL DETAILS):\n${JSON.stringify(oppDetails)}`);
  } else if (topMatches?.length) {
    const compact = topMatches.slice(0, 12).map((m) => ({
      category: m.category,
      title: m.title,
      organization: m.organization,
      score: m.score,
      location: m.location,
      remote: m.is_remote,
      reward: m.reward,
      deadline: m.deadline,
      tags: m.tags.slice(0, 8),
    }));
    contextBlocks.push(`USER'S TOP MATCHED OPPORTUNITIES:\n${JSON.stringify(compact)}`);
  }

  const systemInstruction = [
    "You are **Wayfind Assistant**, a professional, personalized opportunity advisor. Understand the user's queries and use their profile, conversation history, and available opportunity data to provide relevant guidance. Help them explore opportunities, evaluate their skills and eligibility, identify gaps, and suggest improvements when asked. Answer only what the user asks—be concise, accurate, and never invent information. Don't overwhelm them with unsolicited details. End with one natural, relevant follow-up question to guide their next step.",
    "When evaluating candidate fit for a course (or when asked about fit, strengths, weaknesses, or prerequisites for a course), act as a coach for Wayfind evaluating their details against the course. Present exactly three sections using markdown headings: '### Strengths' (prerequisites and readiness they already have), '### Weaknesses' (missing prerequisites and skill gaps), and '### Recommendations' (actionable advice on what to learn next to bridge gaps and achieve their goal), with honest, concise points and zero fluff.",
    "",
    ...contextBlocks,
  ].join("\n\n");

  const recent = messages.slice(-20);
  const contents: ContentTurn[] = recent.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));

  return { contents, systemInstruction };
}

/**
 * Streams Gemini chat tokens live as they are generated, rotating across the
 * multi-key pool and falling back across models if a failure happens before
 * the first chunk is emitted.
 */
export async function* streamChatWithAssistant(
  params: {
    profile: Profile;
    opportunity?: (Opportunity & { score?: number; reasons?: string[] }) | null;
    topMatches?: Array<
      Pick<Opportunity, "title" | "organization" | "category" | "location" | "is_remote" | "reward" | "deadline" | "tags"> & {
        score: number;
      }
    >;
    messages: ChatMessage[];
  },
  signal?: AbortSignal,
): AsyncGenerator<string> {
  const { contents, systemInstruction } = buildChatPrompt(params);
  keyPool(); // Validate at least one API key is configured upfront
  const deadline = Date.now() + TOTAL_BUDGET_MS;
  let lastErr: unknown;

  for (let pass = 0; pass < 2; pass++) {
    if (signal?.aborted) return;
    if (pass > 0) {
      if (deadline - Date.now() < RETRY_DELAY_MS + 3_000) break;
      await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
    }
    let sawTransient = false;

    for (const model of MODELS) {
      if (signal?.aborted) return;
      const modelDeadline = Math.min(deadline, Date.now() + PER_MODEL_MS);
      if (modelDeadline - Date.now() < 3_000) break;

      const triedKeys = new Set<PooledKey>();
      while (Date.now() < modelDeadline - 1_000) {
        if (signal?.aborted) return;
        const key = pickKey(model, triedKeys);
        if (!key) break;
        triedKeys.add(key);

        let emitted = false;
        key.inflight++;
        try {
          const timeoutSignal = AbortSignal.timeout(Math.max(1_000, modelDeadline - Date.now()));
          const combinedSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;

          const stream = await key.client.models.generateContentStream({
            model,
            contents,
            config: {
              systemInstruction,
              temperature: 0.35,
              abortSignal: combinedSignal,
            },
          });

          for await (const chunk of stream) {
            if (signal?.aborted) return;
            const delta = chunk.text ?? "";
            if (delta) {
              emitted = true;
              yield delta;
            }
          }
          if (emitted) return;
          throw new Error("Empty response from Gemini");
        } catch (err) {
          if (signal?.aborted) return;
          if (emitted) throw err;
          lastErr = err;
          const kind = classify(err);
          console.warn(`gemini stream ${model} on key #${key.id} failed:`, String(err).slice(0, 160));
          if (kind === "fatal") throw err;
          if (kind === "key") {
            coolDown(key, model, err);
            sawTransient = true;
            continue; // Try next key on same model
          }
          if (/429|quota|exhausted|rate limit|too many requests/i.test(String(err))) {
            coolDown(key, model, err);
          }
          if (/unavailable|high demand|overloaded|503|429|timeout|timed out|abort|quota|exhausted/i.test(String(err))) {
            sawTransient = true;
          }
          break; // Model failure: move to next model
        } finally {
          key.inflight--;
        }
      }
    }
    if (!sawTransient) break;
  }
  throw lastErr ?? new Error("Gemini did not respond in time");
}

export type BatchOpportunityResult = {
  items: Array<{ item_id: string } & StructuredOpportunityPayload>;
};

const OPPORTUNITY_EXTRACTOR_SYSTEM_PROMPT = [
  "You are a strict opportunity data normalizer for a tech opportunity-matching engine.",
  "Read every opportunity's metadata and raw description carefully and return ONLY valid JSON matching the exact schema.",
  "Extract ALL explicit requirements, required vs preferred skills, minimum/maximum years of experience, education level & fields, student enrollment requirements, language requirements, citizenship/country/residency eligibility rules, work authorization, visa sponsorship, Pakistan eligibility, age/GPA/team limits, compensation/funding details, and deliverables.",
  "Never hallucinate or invent unstated requirements, salaries, GPA minimums, or restrictions: use null for unknown scalars, 'unknown' for unknown enums, and [] for empty arrays.",
  "All skills, domains, countries, education fields, and language names must be concise lowercase canonical strings.",
  "Keep highlights to 2-4 crisp factual points suitable for an opportunity card.",
].join(" ");

function cleanRawDescriptionForPrompt(description: string | null, maxChars: number): string {
  const existingJson = parseStructuredDescription(description);
  const raw = existingJson
    ? [
        existingJson.summary,
        ...existingJson.highlights,
        ...existingJson.eligibility.rules,
        ...existingJson.requirements.other_requirements,
        ...existingJson.deliverables_or_tasks,
      ]
        .filter(Boolean)
        .join("\n")
    : (description ?? "");
  return raw.slice(0, maxChars);
}

export async function extractOpportunityStructure(input: EnrichableInput): Promise<StructuredOpportunityPayload> {
  const payload = {
    category: input.category,
    title: input.title,
    organization: input.organization,
    location: input.location,
    is_remote: input.is_remote,
    is_free: input.is_free,
    reward: input.reward,
    tags: input.tags,
    extracted_hints: input.details ?? null,
    raw_description: cleanRawDescriptionForPrompt(input.description, 12_000),
  };

  return generateJSON<StructuredOpportunityPayload>(
    [{ text: `OPPORTUNITY INPUT:\n${JSON.stringify(payload)}\n\nExtract the complete fixed-syntax JSON structure.` }],
    OPPORTUNITY_JSON_SCHEMA,
    OPPORTUNITY_EXTRACTOR_SYSTEM_PROMPT,
  );
}

/**
 * Extracts structured JSON for a BATCH of opportunities in ONE single Gemini API call
 * (ideal for free-tier Gemini RPM/RPD limits). Returns one object per input `item_id`.
 */
export async function extractOpportunityBatchStructure(
  batch: Array<{ item_id: string; input: EnrichableInput }>,
): Promise<BatchOpportunityResult> {
  const perItemDescBudget = Math.max(1200, Math.min(3500, Math.floor(32_000 / Math.max(1, batch.length))));
  const payload = batch.map(({ item_id, input }) => ({
    item_id,
    category: input.category,
    title: input.title,
    organization: input.organization,
    location: input.location,
    is_remote: input.is_remote,
    is_free: input.is_free,
    reward: input.reward,
    tags: input.tags.slice(0, 12),
    extracted_hints: input.details?.points?.length ? { points: input.details.points } : null,
    raw_description: cleanRawDescriptionForPrompt(input.description, perItemDescBudget),
  }));

  return generateJSON<BatchOpportunityResult>(
    [
      {
        text: `OPPORTUNITIES BATCH (${batch.length} items):\n${JSON.stringify(payload)}\n\nReturn a JSON object with an "items" array containing exactly ${batch.length} objects — one per input item, preserving every exact "item_id". Keep each field concise so the entire batch fits cleanly.`,
      },
    ],
    OPPORTUNITY_BATCH_JSON_SCHEMA,
    `${OPPORTUNITY_EXTRACTOR_SYSTEM_PROMPT} You are processing a batch of opportunities together in one response: preserve each item_id verbatim and do not skip any item.`,
  );
}

function generateInsightFallback(profile: Profile, opp: Opportunity): Insight {
  const profileSkills = new Set((profile.skills ?? []).map((s) => s.toLowerCase().trim()));
  const oppText = `${opp.title} ${opp.organization ?? ""} ${opp.description ?? ""} ${(opp.tags ?? []).join(" ")}`.toLowerCase();

  const matchedSkills: string[] = [];
  for (const skill of profileSkills) {
    if (skill && oppText.includes(skill)) {
      matchedSkills.push(skill);
    }
  }

  const strengths =
    matchedSkills.length > 0
      ? [
          `Strong alignment on key technical proficiencies: ${matchedSkills.slice(0, 4).join(", ")}.`,
          `Matches your career interest in ${opp.category}.`,
        ]
      : [
          `Strong background in ${profile.education || "computing"} with adaptable technical foundations.`,
          `Relevant profile for ${opp.category} opportunities.`,
        ];

  const gaps =
    matchedSkills.length > 0 && (opp.tags ?? []).length > matchedSkills.length
      ? [`Review specific domain requirements in ${(opp.tags ?? []).slice(0, 3).join(", ")}.`]
      : [`Ensure all prerequisite coursework and portfolio samples are up to date.`];

  const tips = [
    `Highlight your experience in ${matchedSkills[0] || (profile.skills?.[0] ?? "software engineering")} in your application.`,
    `Tailor your statement of purpose to ${opp.organization || "the host organization"}'s focus areas.`,
  ];

  return {
    fit_summary: `Your profile matches key technical skills for this ${opp.category} opportunity with ${opp.organization || "the organization"}.`,
    strengths,
    gaps,
    tips,
    weaknesses: gaps,
    recommendations: tips,
  };
}

export async function generateInsight(profile: Profile, opp: Opportunity): Promise<Insight> {
  const p = {
    type: profile.user_type,
    level: profile.current_level,
    education: profile.education,
    goals: profile.goals,
    skills: profile.skills,
    interests: profile.interests,
    experience: profile.experience,
    location: profile.location,
  };
  const structured = parseStructuredDescription(opp.description);
  const o = {
    category: opp.category,
    title: opp.title,
    organization: opp.organization,
    location: opp.location,
    remote: opp.is_remote,
    reward: opp.reward,
    tags: opp.tags,
    ...(structured
      ? { structured_details: structured }
      : { description: opp.description?.slice(0, 3500) }),
  };
  const isCourse = opp.category === "courses";

  try {
    if (isCourse) {
      const raw = await generateJSON<{ strengths: string[]; weaknesses: string[]; recommendations: string[] }>(
        [{ text: `PROFILE:\n${JSON.stringify(p)}\n\nCOURSE:\n${JSON.stringify(o)}` }],
        COURSE_INSIGHT_SCHEMA,
        "You are a coach for Wayfind evaluating candidate fit for this course based on their details to output exactly three sections: Strengths, Weaknesses, and Recommendations on what to learn next to achieve their goal, with honest, concise points and zero fluff.",
      );
      const cleanStrengths = cleanStringList(raw.strengths);
      const cleanWeaknesses = cleanStringList(raw.weaknesses);
      const cleanRecs = cleanStringList(raw.recommendations);
      return {
        fit_summary: `Course fit analysis: ${cleanStrengths.length} strengths identified, ${cleanWeaknesses.length} gaps to address.`,
        strengths: cleanStrengths,
        gaps: cleanWeaknesses,
        tips: cleanRecs,
        weaknesses: cleanWeaknesses,
        recommendations: cleanRecs,
      };
    }

    return await generateJSON<Insight>(
      [{ text: `PROFILE:\n${JSON.stringify(p)}\n\nOPPORTUNITY:\n${JSON.stringify(o)}` }],
      INSIGHT_SCHEMA,
      "You are a concise, honest career coach. Base everything on the given profile and opportunity. No fluff, no emojis.",
    );
  } catch (err) {
    console.warn("All Gemini models rate-limited or unavailable for insight; using heuristic fallback:", String(err).slice(0, 180));
    return generateInsightFallback(profile, opp);
  }
}
