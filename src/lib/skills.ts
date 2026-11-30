/**
 * Lightweight skill/topic vocabulary used to tag opportunities and match them to
 * profiles. Each canonical tag lists the aliases that map to it.
 */
const VOCAB: Record<string, string[]> = {
  javascript: ["javascript", "js", "ecmascript"],
  typescript: ["typescript", "ts"],
  python: ["python", "django", "flask", "fastapi", "pandas", "numpy"],
  java: ["java", "spring", "spring boot"],
  "c++": ["c++", "cpp"],
  "c#": ["c#", ".net", "dotnet", "asp.net"],
  go: ["golang", "go developer", "go engineer"],
  rust: ["rust"],
  kotlin: ["kotlin"],
  swift: ["swift", "ios"],
  php: ["php", "laravel"],
  ruby: ["ruby", "rails"],
  react: ["react", "react.js", "reactjs", "next.js", "nextjs"],
  vue: ["vue", "vue.js", "nuxt"],
  angular: ["angular"],
  node: ["node", "node.js", "nodejs", "express"],
  frontend: ["frontend", "front-end", "front end", "ui developer", "css", "html", "tailwind"],
  backend: ["backend", "back-end", "back end", "api", "microservices"],
  fullstack: ["full stack", "full-stack", "fullstack"],
  mobile: ["mobile", "android", "flutter", "react native"],
  "machine learning": ["machine learning", "ml", "deep learning", "pytorch", "tensorflow", "scikit"],
  ai: ["ai", "artificial intelligence", "llm", "generative ai", "genai", "nlp", "computer vision", "machine learning/ai"],
  "data science": ["data science", "data scientist", "statistics", "analytics"],
  "data engineering": ["data engineer", "etl", "spark", "airflow", "data pipeline"],
  sql: ["sql", "postgres", "postgresql", "mysql", "database"],
  cloud: ["cloud", "aws", "azure", "gcp", "google cloud"],
  devops: ["devops", "docker", "kubernetes", "ci/cd", "terraform", "sre"],
  security: ["security", "cybersecurity", "infosec", "penetration", "ctf"],
  blockchain: ["blockchain", "web3", "crypto", "solidity", "ethereum"],
  design: ["design", "ui/ux", "ux", "figma", "product design", "graphic"],
  product: ["product manager", "product management"],
  marketing: ["marketing", "seo", "growth", "content"],
  sales: ["sales", "business development", "account executive"],
  finance: ["finance", "fintech", "accounting", "banking"],
  "customer support": ["customer support", "customer success", "support"],
  writing: ["writing", "writer", "copywriting", "editor"],
  hardware: ["hardware", "embedded", "iot", "robotics", "electronics"],
  gaming: ["game", "gaming", "unity", "unreal"],
  "algorithms": ["algorithms", "data structures", "dsa", "competitive programming"],
  research: ["research", "phd", "lab", "publication"],
  healthcare: ["health", "healthcare", "medical", "biotech", "bioinformatics"],
  education: ["education", "edtech", "teaching"],
  sustainability: ["climate", "sustainability", "environment", "social good"],
  engineering: ["engineering", "stem", "science"],
  business: ["business", "management", "mba", "entrepreneurship", "startup"],
  "beginner friendly": ["beginner friendly", "beginner", "entry level", "junior", "no experience"],
};

const ALIAS_INDEX: Array<[RegExp, string]> = Object.entries(VOCAB).flatMap(([tag, aliases]) =>
  aliases.map((a) => {
    const esc = a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return [new RegExp(`(^|[^a-z0-9+#])${esc}($|[^a-z0-9+#])`, "i"), tag] as [RegExp, string];
  }),
);

export function extractTags(...texts: Array<string | null | undefined>): string[] {
  const hay = texts.filter(Boolean).join(" \n ").toLowerCase();
  const out = new Set<string>();
  for (const [re, tag] of ALIAS_INDEX) if (re.test(hay)) out.add(tag);
  return [...out];
}

/** Normalize free-form user skills into canonical tags + the raw lowercased terms. */
export function normalizeTerms(terms: string[]): string[] {
  const out = new Set<string>();
  for (const t of terms) {
    const low = t.toLowerCase().trim();
    if (!low) continue;
    out.add(low);
    extractTags(low).forEach((x) => out.add(x));
  }
  return [...out];
}

export const ALL_TAGS = Object.keys(VOCAB);
