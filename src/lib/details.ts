// Structured facts about an opportunity, read from what the source itself publishes (API
// fields and the posting's own text) on every sync. Nothing here is typed in by hand per
// listing: when a posting changes, the next sync re-reads it and the facts change with it.
// When a fact is not stated, it is left out rather than guessed.
//
// `points` are the 2-4 short lines shown on the card ("what is this about").

import { extractTags } from "./skills";

export type OpportunityDetails = {
  /** Short card lines, most useful first. */
  points: string[];
  employment?: string; // "Full-time", "Part-time", "Contract", "Freelance", "Internship", "Working student"
  seniority?: string; // "Entry level", "Junior", "Mid-level", "Senior", "Lead"
  experience?: string; // "3+ years"
  education?: string; // "Bachelor's degree in Computer Science", "Enrolled university student"
  languages?: string[]; // ["German (C1)", "English"]
  skills?: string[]; // display names: ["Python", "SQL", "AWS"]
  salary?: string;
  perks?: string[]; // ["Visa sponsorship", "Relocation support"]
  workAuth?: string; // "US work authorization required", "EU/EEA work permit required"
  /** The posting's own requirement bullets (first few), when it lists them. */
  requirements?: string[];
  format?: string; // "Online", "In-person", "Hybrid", "Self-paced"
  eligibility?: string;
  level?: string; // study level for scholarships/courses: "Master's & PhD", "Beginner"
  funding?: string; // "Fully funded"
  duration?: string;
};

// ---------------------------------------------------------------------------
// Text helpers

const ENTITIES: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', ndash: "–", mdash: "—", hellip: "…", bull: "•", euro: "€", pound: "£" };
export function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}

const clean = (s: string) => decodeEntities(s.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

/** Some feeds (e.g. Greenhouse via Arbeitnow) send HTML with tags entity-encoded ("&lt;div class=&quot;...&quot;&gt;"); unwrap them cleanly. */
export function normalizeHtml(html: string | null | undefined): string {
  if (!html) return "";
  let s = html;
  for (let pass = 0; pass < 2; pass++) {
    if (!/&lt;\/?[a-z]|&amp;(?:lt|gt|nbsp|amp|quot);/i.test(s)) break;
    s = decodeEntities(s);
  }
  return s;
}

/** HTML to readable plain text that keeps paragraphs and bullet points. */
export function htmlToText(input: string | null | undefined, max = 3000): string {
  const html = normalizeHtml(input);
  if (!html) return "";
  const stripped = html
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<li[^>]*>/gi, "\n• ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|ul|ol|li)>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  const text = decodeEntities(decodeEntities(stripped))
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return text.length > max ? text.slice(0, max - 1).trimEnd() + "…" : text;
}

const cap = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);
const uniq = <T,>(a: T[]) => [...new Set(a)];

// ---------------------------------------------------------------------------
// Requirement bullets: list items under a "requirements"-type heading.

const REQ_HEADING =
  /require|qualif|what you (bring|need|have)|you (bring|have|offer)|your (profile|skills|background|experience)|who you are|about you|must[- ]have|ideal candidate|we('re| are) looking for|looking for|dein profil|ihr profil|anforderung|was du mitbringst|was sie mitbringen|das bringst du mit|das bringen sie mit|qualifikation|voraussetzung/i;
const OTHER_HEADING =
  /benefit|we offer|what we offer|perks|why (join|us)|about us|responsib|your (tasks|role|mission)|what you('ll| will) do|aufgaben|wir bieten|was wir bieten|deine aufgaben|ihre aufgaben|über uns|nice[- ]to[- ]have|bonus|plus/i;

export function requirementBullets(input: string | null | undefined, max = 5): string[] {
  return sectionBullets(input, REQ_HEADING, max, OTHER_HEADING);
}

/** List items (or short lines) under headings that match `heading`, in document order. */
export function sectionBullets(input: string | null | undefined, heading: RegExp, max = 5, notHeading?: RegExp): string[] {
  const html = normalizeHtml(input);
  if (!html) return [];
  // Tokens in document order: headings (h1-6, a paragraph that is only bold text, or a short
  // paragraph ending in ':') and list items.
  const re = /<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>|<p[^>]*>\s*<(?:strong|b)>([\s\S]*?)<\/(?:strong|b)>\s*:?\s*<\/p>|<p[^>]*>([^<]{3,80}:)\s*<\/p>|<li[^>]*>([\s\S]*?)<\/li>/gi;
  const out: string[] = [];
  let inReq = false;
  for (const m of html.matchAll(re)) {
    const label = m[1] ?? m[2] ?? m[3];
    if (label != null) {
      const h = clean(label);
      // A requirements heading opens the section; any other heading (benefits, tasks, ...) closes it.
      inReq = heading.test(h) && !(notHeading?.test(h) && !/require|profil|qualif|eligib/i.test(h));
      continue;
    }
    if (inReq && m[4] != null) {
      const item = clean(m[4]).replace(/^[•\-–*]\s*/, "");
      if (item.length >= 6) out.push(cap(item, 160));
      if (out.length >= max) break;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Individual facts from free text (English and German postings).

// "degree" alone counts only as a qualification ("a degree in X", "university degree"), never
// as an amount ("a high degree of ownership", "a degree of ambiguity").
const DEGREE =
  /\b(ph\.?d\.?|doctorate|doctoral|master'?s|master of (?:science|arts|engineering|business|computer|technology)|master degree|m\.?sc\.?|msc|mba|diplom|bachelor'?s?|b\.?sc\.?|bsc|undergraduate degree|university degree|college degree|degree (in|or equivalent)|(a|your|completed|relevant|technical) degree\b(?! of)|studium|hochschulabschluss|studienabschluss)\b/i;

/**
 * The education a posting asks for, from the sentence that states it: the lowest level it
 * requires (a higher one it only "prefers" is noted), the field when named, and whether the
 * degree itself is only preferred. Examples from real postings:
 *   "a Master's degree (PhD preferred) in physics, electrical engineering, photonics, or a related field"
 *     -> "Master's degree in physics, electrical engineering, photonics (PhD preferred)"
 *   "a degree in accountancy and/or finance is preferred but not a hard requirement"
 *     -> "Degree in accountancy and/or finance (preferred)"
 */
export function educationFrom(text: string): string | undefined {
  if (/\b(currently enrolled|enrolled (as a |in a )?(student|university)|immatrikuliert|eingeschrieben|current(ly)? (a )?(university )?student|working student|werkstudent)/i.test(text))
    return "Enrolled university student";
  const sentences = text.split(/(?<=[.!?;])\s+|\n+|•/).map((x) => x.trim());
  const sentence = sentences.find((x) => DEGREE.test(x) && !/\b(for more than|years ago|founded|our (team|founders))\b/i.test(x));
  if (!sentence) {
    if (/\b(abgeschlossene (berufs)?ausbildung|vocational training)\b/i.test(text)) return "Completed vocational training";
    if (/\b(no (formal )?degree (is )?required|degree not required|without a degree)\b/i.test(text)) return "No degree required";
    return undefined;
  }
  const has = (re: RegExp) => re.test(sentence);
  const prefersPhd = has(/\b(ph\.?d|doctorate)\b[^.,;]{0,15}\b(preferred|a plus|is a plus|desirable|bonus)|\(ph\.?d[^)]*preferred\)/i);
  const level = has(/\bbachelor'?s?\b|\bb\.?sc\b|\bbsc\b|undergraduate degree/i)
    ? "Bachelor's degree"
    : has(/\bmaster'?s\b|\bmaster of\b|\bmaster degree\b|\bm\.?sc\b|\bmsc\b|\bdiplom\b/i)
      ? "Master's degree"
      : has(/\bmba\b/i)
        ? "MBA"
        : has(/\b(ph\.?d|doctorate|doctoral)\b/i) && !prefersPhd
          ? "PhD"
          : has(/abgeschlossenes? (hochschul)?studium|hochschulabschluss|studienabschluss/i)
            ? "University degree"
            : "Degree";
  // Field: "... in <field>[, or a related field]".
  const f =
    sentence.match(/\b(?:degree|bachelor'?s?|master'?s?|ph\.?d\.?|mba|b\.?sc\.?|m\.?sc\.?|studium)(?:\s*\([^)]*\))?\s+in\s+([^.;:()]{3,200})/i) ??
    sentence.match(/\b(?:bachelor|master)\s+of\s+((?:science|arts|engineering|business)[^.;:()]{0,60})/i);
  let field = f?.[1]
    .replace(
      /\s*(,?\s*(or|and|oder|und) (a |an |any |einem |einer |eine )?(related|similar|relevant|equivalent|comparable|vergleichbar\w*|ähnlich\w*|another)\b.*|\s+(related field|is|are|would|will|with|from|preferred|recommended|or equivalent|and \d|plus)\b.*)$/i,
      "",
    )
    .replace(/[,\s]+(or|and|oder|und)$/i, "")
    .replace(/^(a|an|the|any)\s+/i, "")
    .replace(/[,\s]+$/, "")
    .trim();
  // Long lists of fields: keep the first few whole names.
  if (field && field.length > 70) field = field.slice(0, 70).replace(/,[^,]*$/, "").trim();
  if (field && (field.length < 3 || /^(relevant|related|similar|technical|quantitative|equivalent)\b/i.test(field))) field = "a related field";
  const preferred = has(/\b(preferred|recommended|desirable|a plus|nice to have|not a (hard )?requirement|advantageous|von vorteil|wünschenswert)\b/i) && !prefersPhd;
  const equiv = /\bor equivalent( practical)? experience|or comparable experience|oder vergleichbare/i.test(sentence);
  const base = level === "Degree" ? (field ? "Degree" : "University degree") : level;
  const extras = [prefersPhd && "PhD preferred", preferred && "preferred", equiv && "or equivalent experience"].filter(Boolean);
  return `${base}${field ? ` in ${field}` : ""}${extras.length ? ` (${extras.join(", ")})` : ""}`;
}

export function experienceFrom(text: string): string | undefined {
  const m =
    text.match(/(\d{1,2})\s*\+?\s*(?:[-–]\s*(\d{1,2})\s*)?(?:years?|yrs?|jahre?n?)\b[^.]{0,40}?(?:experience|erfahrung|berufserfahrung|in (a|the|similar))/i) ??
    text.match(/(?:experience|erfahrung)[^.]{0,30}?(\d{1,2})\s*\+?\s*(?:[-–]\s*(\d{1,2})\s*)?(?:years?|yrs?|jahre?n?)\b/i);
  if (!m) return undefined;
  const a = +m[1];
  const b = m[2] ? +m[2] : null;
  if (!a || a > 20 || (b && (b < a || b > 25))) return undefined;
  return b ? `${a}–${b} years` : `${a}+ years`;
}

const LEVEL = /\b(A1|A2|B1|B2|C1|C2)\b/;
export function languagesFrom(text: string): string[] {
  const out: string[] = [];
  for (const [name, re] of [
    ["German", /\b(german|deutsch)(kenntnisse|sprachkenntnisse)?\b/i],
    ["English", /\b(english|englisch)(kenntnisse)?\b/i],
    ["French", /\b(french|französisch)\b/i],
    ["Dutch", /\b(dutch|niederländisch)\b/i],
  ] as const) {
    // Only count a language when the text asks for it (fluency/level/required), not just mentions it.
    const near = new RegExp(
      `(${re.source})[^.\\n]{0,50}\\b(skills|fluent|fluency|level|required|proficien\\w*|native|business|C1|C2|B2|B1|kenntnisse|fließend\\w*|verhandlungssicher\\w*|sehr gut\\w*|gute?)\\b|\\b(fluent|fluency in|native|business[- ]fluent|proficien\\w* in|excellent|very good|good|strong|sehr gute?|fließende?|verhandlungssichere?|gute?)\\b[^.\\n]{0,25}(${re.source})`,
      "i",
    );
    const hit = text.match(near);
    if (!hit) continue;
    const lvl = text.slice(Math.max(0, (hit.index ?? 0) - 30), (hit.index ?? 0) + hit[0].length + 30).match(LEVEL);
    out.push(lvl ? `${name} (${lvl[1]})` : name);
  }
  return out;
}

/** True when the posting itself is written in German (so German is effectively required). */
export function isGermanText(text: string): boolean {
  const words = text.toLowerCase().match(/\b(und|wir|sie|der|die|das|mit|für|deine?|ihre?|bei|eine?n?|zu|von)\b/g) ?? [];
  return words.length >= 12 && words.length / Math.max(1, text.split(/\s+/).length) > 0.08;
}

export function salaryFrom(text: string): string | undefined {
  const m = text.match(
    /(?:salary|gehalt|compensation|vergütung|pay(?: range)?|brutto|gross|base)[^.\n]{0,40}?((?:€|EUR|\$|USD|£|GBP)\s?\d[\d.,]*\s?[kK]?(?:\s?(?:[-–]|to|bis)\s?(?:€|EUR|\$|USD|£)?\s?\d[\d.,]*\s?[kK]?)?(?:\s?(?:€|EUR))?(?:\s?(?:per|\/|a|pro)\s?(?:year|annum|month|hour|yr|jahr|monat|stunde))?)/i,
  );
  return m ? m[1].replace(/\s+/g, " ").trim() : undefined;
}

export function perksFrom(text: string): string[] {
  const out: string[] = [];
  if (/\bvisa sponsorship\b|\bsponsor (your |a )?(work )?visa|\bvisa support\b/i.test(text) && !/\b(no|not|unable to|cannot|can't|don't|do not|without)\b[^.]{0,30}\b(visa|sponsor)/i.test(text))
    out.push("Visa sponsorship");
  if (/\brelocation (support|package|assistance|budget)|\bumzugs(hilfe|unterstützung|kosten)/i.test(text)) out.push("Relocation support");
  return out;
}

/** Explicit work-authorization, residency, or sponsorship restriction stated in a job posting. */
export function workAuthFrom(text: string): string | undefined {
  const parts: string[] = [];
  if (/\b(no|not|unable to|cannot|can't|don't|do not|without)\b[^.\n]{0,35}\b(visa|sponsor)/i.test(text)) {
    parts.push("No visa sponsorship");
  }
  if (/\b(us|u\.s\.|united states)\s+(work authorization|citizen(ship)?|permanent resident|green card)\b|\bauthorized to work in the (us|u\.s\.|united states)\b/i.test(text)) {
    parts.push("US work authorization required");
  } else if (/\b(eu|eea|european union)\s+(work permit|work authorization|citizen(ship)?|residency)\b|\b(valid )?(work permit|arbeitserlaubnis)\b[^.\n]{0,30}\b(germany|deutschland|eu|eea|switzerland|austria)\b/i.test(text)) {
    parts.push("EU/local work permit required");
  } else if (/\b(uk|united kingdom)\s+(right to work|work authorization|visa)\b|\bright to work in the uk\b/i.test(text)) {
    parts.push("UK right to work required");
  } else if (/\bsecurity clearance\b|\b(ts\/sci|secret clearance|public trust)\b/i.test(text)) {
    parts.push("Security clearance required");
  }
  const reside = text.match(
    /\b(?:[Mm]ust (?:be )?(?:based|located|reside|living)|[Cc]andidates? must be (?:based|located|in)|[Oo]pen only to residents of)\s+(?:in\s+)?([A-Z][A-Za-z ,/()-]{2,45})(?=[.;,\n]|$)/,
  );
  if (reside?.[1] && !/^(a|an|the|our|this|one)\b/i.test(reside[1].trim())) {
    parts.push(`Must be based in ${reside[1].trim()}`);
  }
  return parts.length ? uniq(parts).join(" · ") : undefined;
}

/** Extract explicit eligibility / prerequisite / target-audience bullets or lines from HTML/text. */
export function eligibilityLinesFrom(htmlOrText: string | null | undefined, max = 4): string[] {
  if (!htmlOrText) return [];
  const heading = /eligib|who (can|should) (attend|apply|join|participate)|prereq|requirements?|target audience|audience|participants/i;
  const bullets = sectionBullets(htmlOrText, heading, max);
  if (bullets.length) return bullets;
  const text = htmlToText(htmlOrText, 8_000);
  const sentences = text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.replace(/^•\s*/, "").trim())
    .filter((s) => s.length >= 15 && s.length <= 220);
  const cue =
    /\b(eligib\w*|open to|only for|exclusively for|designed for|intended for|must be (a |an )?(student|enrolled|undergraduate|graduate|phd|18|13|citizen|resident)|prerequisite|required to bring|bring your (own )?laptop|prior (knowledge|experience) (of|in|with))\b/i;
  return uniq(sentences.filter((s) => cue.test(s))).slice(0, max).map((s) => cap(s, 180));
}

export type DescriptionSection = {
  heading?: string;
  body?: string | string[] | null | undefined;
};

/**
 * Assemble a clean, structured plain-text description body (stored after the top "• " card
 * points) with high-signal sections like Eligibility and Requirements first so downstream
 * matchers and AI advisors never lose them to truncation.
 */
export function composeDescription(sections: DescriptionSection[], max = 4500): string {
  const blocks: string[] = [];
  for (const sec of sections) {
    if (!sec.body) continue;
    let content: string;
    if (Array.isArray(sec.body)) {
      const items = uniq(sec.body.map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean));
      if (!items.length) continue;
      content = items.map((x) => (x.startsWith("- ") ? x : `- ${x}`)).join("\n");
    } else {
      content = sec.body.trim();
      if (!content) continue;
    }
    blocks.push(sec.heading ? `${sec.heading}:\n${content}` : content);
  }
  const full = blocks.join("\n\n").trim();
  return full.length > max ? full.slice(0, max - 1).trimEnd() + "…" : full;
}

const NICE: Record<string, string> = {
  javascript: "JavaScript", typescript: "TypeScript", python: "Python", java: "Java", "c++": "C++", "c#": "C#/.NET", go: "Go",
  rust: "Rust", kotlin: "Kotlin", swift: "Swift", php: "PHP", ruby: "Ruby", react: "React", vue: "Vue", angular: "Angular",
  node: "Node.js", frontend: "Frontend", backend: "Backend", fullstack: "Full-stack", mobile: "Mobile", "machine learning": "Machine learning",
  ai: "AI", "data science": "Data science", "data engineering": "Data engineering", sql: "SQL", cloud: "Cloud", devops: "DevOps",
  security: "Security", blockchain: "Blockchain", design: "Design", product: "Product", marketing: "Marketing", sales: "Sales",
  finance: "Finance", "customer support": "Customer support",
};
/** Skills the posting mentions, as display names, technical ones first. */
const NON_TECH = new Set(["marketing", "sales", "finance", "customer support", "product", "design"]);
/**
 * Skills the posting asks for, as display names, technical ones first. Broad areas (design,
 * marketing, sales, finance, ...) are common words in any posting, so they only count when
 * the job title itself is in that area.
 */
export function skillsFrom(title: string, ...texts: string[]): string[] {
  const titleTags = new Set(extractTags(title));
  const tags = extractTags(title, ...texts).filter((t) => NICE[t] && (!NON_TECH.has(t) || titleTags.has(t)));
  return uniq([...tags.filter((t) => !NON_TECH.has(t)), ...tags.filter((t) => NON_TECH.has(t))].map((t) => NICE[t])).slice(0, 6);
}

// ---------------------------------------------------------------------------
// Jobs and internships (Arbeitnow, Remotive)

const EMPLOYMENT: [RegExp, string][] = [
  [/werkstudent|working student|student college/i, "Working student"],
  [/intern|praktik|trainee|apprentice|ausbildung/i, "Internship"],
  [/part[- _]?time|teilzeit/i, "Part-time"],
  [/freelance|freiberuf/i, "Freelance"],
  [/contract|befristet|fixed term/i, "Contract"],
  [/full[- _]?time|vollzeit|fulltime|permanent|unbefristet/i, "Full-time"],
];
const SENIORITY: [RegExp, string][] = [
  [/\b(head of|director|principal|staff|lead|teamleitung|leiter)\b/i, "Lead"],
  [/\b(senior|sr\.?)\b/i, "Senior"],
  [/\b(junior|jr\.?|berufseinst\w*|entry[- ]level|graduate|absolvent)\b/i, "Entry level"],
  [/\bmid([- ]level|[- ]senior)?\b|\bprofessional \/ experienced|\bberufserfahren\b|\bexperienced\b/i, "Experienced"],
];

/** Sentences that state what the candidate needs (where education, skills and languages live). */
const NEEDS = /\b(require|must|should|you (have|hold|bring|know)|ideally|degree|qualif|experience (with|in)|knowledge of|proficien|familiar(ity)? with|skills? in|hands-on|background in|bring|profil|mitbringst|mitbringen|voraussetz|erfahrung|kenntnisse|abgeschlossen)/i;
function needSentences(text: string): string {
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .filter((s) => NEEDS.test(s))
    .join(". ");
}
/** A one-line "what the role is" from the posting, used when few facts are stated. */
function roleLine(text: string): string | undefined {
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.replace(/^•\s*/, "").trim())
    .find((s) => s.length > 30 && /\b(looking for|you('ll| will) (be|join|work|help|build|own|lead)|in this role|as (a|an|our) [A-Z]|wir suchen|als [A-Z]\w+ (bist|wirst)|deine aufgabe)/i.test(s));
}

export function jobDetails(input: {
  title: string;
  html: string;
  types?: string[];
  salary?: string | null;
}): OpportunityDetails {
  const { title } = input;
  const html = normalizeHtml(input.html);
  const text = htmlToText(html, 20_000);
  const types = (input.types ?? []).join(" ");
  const employment = EMPLOYMENT.find(([re]) => re.test(`${types} ${title}`))?.[1];
  const seniority = SENIORITY.find(([re]) => re.test(title))?.[1] ?? SENIORITY.find(([re]) => re.test(types))?.[1];
  const requirements = requirementBullets(html, 6);
  // Facts are read from the requirements first (most precise), then from the whole posting.
  const reqText = [requirements.join(". "), needSentences(text)].filter(Boolean).join(". ");
  const education = educationFrom(reqText);
  const experience = experienceFrom(reqText);
  let languages = uniq(languagesFrom(reqText)).filter(
    (l, i, all) => !all.some((o, j) => j !== i && o.startsWith(l.split(" ")[0]) && o.length > l.length),
  );
  if (!languages.some((l) => l.startsWith("German")) && isGermanText(text)) languages = ["German (posting in German)", ...languages];
  const skills = skillsFrom(title, reqText);
  const salary = input.salary?.trim() || salaryFrom(text);
  const perks = perksFrom(text);
  const workAuth = workAuthFrom(text);

  const points: string[] = [];
  const kind = [employment, seniority].filter(Boolean).join(" · ");
  if (kind) points.push(kind);
  const need = [education, experience && `${experience} experience`].filter(Boolean).join(" · ");
  if (need) points.push(need);
  if (skills.length) points.push(`Skills: ${skills.slice(0, 4).join(", ")}`);
  // English is assumed for these boards; call out other languages, German first.
  const lang = languages.find((l) => l.startsWith("German")) ?? languages.find((l) => !l.startsWith("English"));
  if (lang) points.push(lang.startsWith("German (posting") ? "German-language posting" : `${lang} required`);
  if (salary) points.push(`Salary: ${salary}`);
  if (perks.length) points.push(perks.join(" · "));
  if (points.length < 3) {
    const extra = requirements[0] ?? roleLine(text);
    if (extra) points.push(extra);
  }

  return {
    points: points.slice(0, 4).map((p) => cap(p, 90)),
    employment,
    seniority,
    experience,
    education,
    languages: languages.length ? languages : undefined,
    skills: skills.length ? skills : undefined,
    salary,
    perks: perks.length ? perks : undefined,
    workAuth,
    requirements: requirements.length ? requirements : undefined,
  };
}

/**
 * Structured job/internship description: places extracted eligibility & requirements (parsed
 * from the full posting) at the top so long company intros never push qualifications past the
 * truncation limit, followed by the cleaned posting text.
 */
export function buildJobDescription(input: {
  html: string;
  details: OpportunityDetails;
  location?: string | null;
  isRemote?: boolean;
  max?: number;
}): string {
  const { html, details, location, isRemote, max = 4500 } = input;
  const eligLines: string[] = [];
  const roleType = [details.employment, details.seniority].filter(Boolean).join(" · ");
  if (roleType) eligLines.push(`Role & Level: ${roleType}`);
  if (details.education) eligLines.push(`Education: ${details.education}`);
  if (details.experience) eligLines.push(`Experience: ${details.experience}`);
  if (details.languages?.length) eligLines.push(`Languages: ${details.languages.join(", ")}`);
  if (details.workAuth) eligLines.push(`Work Authorization / Location: ${details.workAuth}`);
  else if (location) eligLines.push(`Location: ${location}${isRemote && !/remote/i.test(location) ? " (Remote)" : ""}`);
  if (details.skills?.length) eligLines.push(`Key Skills: ${details.skills.join(", ")}`);
  if (details.salary) eligLines.push(`Compensation: ${details.salary}`);
  if (details.perks?.length) eligLines.push(`Perks: ${details.perks.join(", ")}`);

  const header = composeDescription(
    [
      { heading: "Eligibility & Qualifications", body: eligLines },
      { heading: "Key Requirements", body: details.requirements },
    ],
    2000,
  );
  const remaining = Math.max(1200, max - header.length - 30);
  const fullText = htmlToText(html, remaining);
  return composeDescription(
    [
      ...(header ? [{ body: header }] : []),
      { heading: "About the Role", body: fullText },
    ],
    max,
  );
}

// ---------------------------------------------------------------------------
// Programmes written as prose (curated scholarships, research, courses)

export function proseDetails(text: string, extra: Partial<OpportunityDetails> = {}): OpportunityDetails {
  // Strip negative exclusions ("Not for PhD students"), mentor references ("working with PhD
  // students"), and prerequisite phrases ("requires a bachelor's degree") before inferring the
  // target study level so cards never mislabel an undergraduate or graduate programme.
  const positiveText = text
    .replace(/\b(?:not (?:open )?(?:for|to)|rarely open to|working with|paired with|mentored by|alongside)[^.;\n]*/gi, " ")
    .replace(/\b(?:requir(?:es?|ing)|hold(?:ing)?|completed|earning|with)\s+(?:a\s+|an\s+)?(?:completed\s+)?(?:undergraduate|bachelor'?s?|first)\s+degree\b/gi, " ")
    .replace(/\bin (?:their|your) final undergraduate year\b/gi, " ");
  const hasUndergrad = /\b(undergraduate|bachelor'?s?|b\.?sc\.?|\bbs\b)\b/i.test(positiveText);
  const hasMasters =
    /\b(master'?s|master of (?:science|arts|engineering|business)|master degree|m\.?sc\.?|\bms(?=\s*(?:\/|,|&|and\b|or\b|degree|students?|program(?:me)?s?|in\b|mphil|ph\.?d))|\bmba\b|graduate (?:study|degree|student|programme|program|applicant)s?|postgraduate)\b/i.test(
      positiveText,
    );
  const hasPhd = /\b(ph\.?d\.?|doctoral)\b/i.test(positiveText);
  const level =
    hasUndergrad && hasMasters && hasPhd
      ? "Undergraduate, Master's & PhD"
      : hasUndergrad && hasMasters
        ? "Undergraduate & Master's"
        : hasMasters && hasPhd
          ? "Master's & PhD"
          : hasPhd
            ? "PhD"
            : hasMasters
              ? "Master's"
              : hasUndergrad
                ? "Undergraduate"
                : /\bbeginner|no prior|from scratch|introduct/i.test(positiveText)
                  ? "Beginner friendly"
                  : undefined;
  const funding = /\bfully[- ]funded|full[- ]cost|covers? (tuition|fees)[^.]*(stipend|living|travel)|full tuition/i.test(text)
    ? "Fully funded"
    : /\b(stipend|paid|salary|allowance)\b/i.test(text)
      ? "Stipend"
      : undefined;
  const duration = text.match(/\b(\d{1,2}|one|two|three|six|twelve)[- ](week|month|year)s?\b/i)?.[0];
  const eligibility = positiveText.match(/\b(?:for|open to)\s+((?:outstanding |international |women |female |pakistani |young |students?|graduates?|undergraduates?|applicants|researchers|leaders|developers|professionals)[^.;]{0,140})/i)?.[1];
  const sentences = text.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => s.length > 12);

  const points: string[] = [];
  const head = [level, funding, duration].filter(Boolean).join(" · ");
  if (head) points.push(head);
  if (eligibility) points.push(`For ${eligibility.replace(/[,\s]+$/, "")}`);
  for (const s of sentences) {
    if (points.length >= 3) break;
    if (!points.some((p) => s.includes(p))) points.push(s.replace(/\.$/, ""));
  }
  return { points: points.slice(0, 3).map((p) => cap(p, 100)), level, funding, duration, eligibility, ...extra };
}

/** Points from facts a source already gives as fields (events, contests, courses). */
export function factDetails(points: (string | null | undefined | false)[], extra: Partial<OpportunityDetails> = {}): OpportunityDetails {
  return { points: uniq(points.filter((p): p is string => !!p && p.trim().length > 0)).slice(0, 4).map((p) => cap(p, 90)), ...extra };
}

// ---------------------------------------------------------------------------
// Storage: the points live at the top of `description` as "• " lines, then a blank line,
// then the description itself. No extra database column is needed.

const FACT = "• ";
const MAX_POINTS = 4;

/** Description with the card points written as its first lines. */
export function withFacts(description: string | null | undefined, points: string[] | undefined): string | null {
  const body = (description ?? "").trim();
  const lines = (points ?? [])
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .slice(0, MAX_POINTS);
  if (!lines.length) return body || null;
  return `${lines.map((p) => FACT + p).join("\n")}${body ? `\n\n${body}` : ""}`;
}

/** The card points stored at the top of a description, and the rest of the text. */
export function readFacts(description: string | null | undefined): { points: string[]; body: string } {
  const text = description ?? "";
  // 1-4 "• " lines, then a blank line (or the end). A body that merely starts with a longer
  // bullet list does not match.
  const m = text.match(/^((?:• [^\n]+\n){0,3}• [^\n]+)(?:\n\n|\n?$)/);
  if (!m) return { points: [], body: text };
  return { points: m[1].split("\n").filter(Boolean).map((l) => l.slice(FACT.length).trim()), body: text.slice(m[0].length).trim() };
}
