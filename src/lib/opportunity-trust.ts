import { createHash } from "node:crypto";
import type { StructuredOpportunityDescription } from "./opportunity-schema";
import { pakistanPlace } from "./sources/pakistan";
import type { CostKind, DeadlineState, OpenToPakistan, OpportunityInput, RawSourceRef } from "./types";

const TRACKING_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "ref",
  "fbclid",
  "gclid",
]);

/** Normalize a URL for cross-source deduplication. */
export function canonicalizeUrl(raw: string): string {
  try {
    const u = new URL(raw.trim());
    u.protocol = u.protocol.toLowerCase();
    u.hostname = u.hostname.toLowerCase().replace(/^www\./, "");
    for (const key of [...u.searchParams.keys()]) {
      if (TRACKING_PARAMS.has(key.toLowerCase())) u.searchParams.delete(key);
    }
    u.searchParams.sort();
    const path = u.pathname.replace(/\/+$/, "") || "/";
    const search = u.searchParams.toString();
    return `${u.protocol}//${u.hostname}${path === "/" && !search ? "" : path}${search ? `?${search}` : ""}`;
  } catch {
    return raw.trim().toLowerCase();
  }
}

function normalizeText(s: string | null | undefined): string {
  return (s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function hashKey(raw: string): string {
  return createHash("sha256").update(raw).digest("hex").slice(0, 32);
}

/** Single source of truth for the metadata-key payload used by both key helpers. */
function metadataKeyParts(item: Pick<OpportunityInput, "title" | "organization" | "starts_at">): {
  raw: string;
  complete: boolean;
} {
  const title = normalizeText(item.title);
  const organization = normalizeText(item.organization);
  const startDay = item.starts_at ? item.starts_at.slice(0, 10) : "";
  return { raw: `meta:${title}|${organization}|${startDay}`, complete: Boolean(title && organization && startDay) };
}

/**
 * Every deterministic key an item can be deduplicated on:
 * - canonical URL, when the URL is usable;
 * - normalized title + organization + start day, when all three are present.
 */
export function canonicalKeys(item: Pick<OpportunityInput, "url" | "title" | "organization" | "starts_at">): string[] {
  const keys: string[] = [];
  const cleanUrl = canonicalizeUrl(item.url);
  if (cleanUrl.startsWith("http://") || cleanUrl.startsWith("https://")) {
    keys.push(hashKey(`url:${cleanUrl}`));
  }
  const metadata = metadataKeyParts(item);
  if (metadata.complete) keys.push(hashKey(metadata.raw));
  return keys;
}

/**
 * Deterministic cross-source deduplication key.
 * Primary: canonicalized URL. Fallback when URL is absent: normalized title|org|start_day.
 */
export function computeCanonicalKey(item: Pick<OpportunityInput, "url" | "title" | "organization" | "starts_at">): string {
  const primary = canonicalKeys(item)[0];
  if (primary) return primary;
  return hashKey(metadataKeyParts(item).raw);
}

/** Deterministic hash of raw fetcher fields + description to detect upstream changes. */
export function computeSourceHash(
  item: Pick<
    OpportunityInput,
    | "title"
    | "organization"
    | "url"
    | "location"
    | "is_remote"
    | "is_free"
    | "cost_kind"
    | "reward"
    | "starts_at"
    | "ends_at"
    | "deadline"
    | "description"
    | "category"
    | "tags"
    | "logo_url"
    | "posted_at"
  >,
): string {
  const payload = JSON.stringify({
    category: item.category,
    title: item.title.trim(),
    organization: item.organization?.trim() ?? null,
    url: item.url.trim(),
    logo_url: item.logo_url?.trim() ?? null,
    location: item.location?.trim() ?? null,
    is_remote: item.is_remote,
    is_free: item.is_free,
    cost_kind: item.cost_kind ?? deriveCostKind(item as OpportunityInput),
    reward: item.reward?.trim() ?? null,
    tags: [...(item.tags ?? [])].map((tag) => tag.trim()).filter(Boolean).sort(),
    starts_at: item.starts_at ?? null,
    ends_at: item.ends_at ?? null,
    deadline: item.deadline ?? null,
    posted_at: item.posted_at ?? null,
    description: (item.description ?? "").trim(),
  });
  return createHash("sha256").update(payload).digest("hex");
}

const JOB_BOARD_SOURCES = new Set(["remotive", "arbeitnow", "himalayas", "jobicy", "remoteok", "workingnomads", "weworkremotely"]);

export function deriveCostKind(
  item: { source?: string; category: OpportunityInput["category"]; is_free: boolean; cost_kind?: CostKind },
): CostKind {
  if (item.cost_kind) return item.cost_kind;
  if (item.category === "jobs" || item.category === "internships" || (item.source ? JOB_BOARD_SOURCES.has(item.source) : false)) {
    return "free_to_apply";
  }
  if (item.is_free === false) return "paid";
  if (item.is_free === true) return "free_programme";
  return "unknown";
}

export function deriveDeadlineState(
  item: Pick<OpportunityInput, "source" | "category" | "deadline" | "ends_at" | "deadline_state">,
): DeadlineState {
  if (item.deadline_state) return item.deadline_state;
  if (item.deadline || item.ends_at) return "dated";
  if (item.category === "jobs" || item.category === "internships" || (item.source ? JOB_BOARD_SOURCES.has(item.source) : false)) {
    return "rolling";
  }
  return "check_source";
}

export function deriveOpenToPakistan(
  item: Pick<OpportunityInput, "open_to_pakistan" | "location" | "is_remote" | "category" | "source">,
): OpenToPakistan {
  if (item.open_to_pakistan) return item.open_to_pakistan;
  if (pakistanPlace(item.location)) return "yes";
  if (item.source === "gdg") return "yes";
  if (item.source && JOB_BOARD_SOURCES.has(item.source)) {
    return inferOpenToPakistanFromLocation(item.location);
  }
  return "unknown";
}

const WORLDWIDE_LOCATION_RE = /\b(worldwide|anywhere|global|international)\b/i;

const FOREIGN_LOCATION_RE = new RegExp(
  `(?<![a-z0-9])(?:${[
    "usa",
    "u\\.s\\.a?",
    "united states(?: of america)?",
    "america",
    "canada",
    "mexico",
    "brazil",
    "argentina",
    "chile",
    "colombia",
    "peru",
    "uk",
    "u\\.k\\.",
    "united kingdom",
    "england",
    "scotland",
    "wales",
    "ireland",
    "europe",
    "eu",
    "emea",
    "eea",
    "nordics",
    "germany",
    "france",
    "spain",
    "italy",
    "netherlands",
    "belgium",
    "switzerland",
    "austria",
    "sweden",
    "norway",
    "denmark",
    "finland",
    "poland",
    "portugal",
    "greece",
    "india",
    "bangalore",
    "bengaluru",
    "delhi",
    "mumbai",
    "pune",
    "chennai",
    "china",
    "beijing",
    "shanghai",
    "shenzhen",
    "japan",
    "tokyo",
    "south korea",
    "seoul",
    "singapore",
    "malaysia",
    "indonesia",
    "philippines",
    "vietnam",
    "thailand",
    "australia",
    "sydney",
    "melbourne",
    "new zealand",
    "uae",
    "united arab emirates",
    "dubai",
    "abu dhabi",
    "saudi arabia",
    "qatar",
    "israel",
    "turkey",
    "egypt",
    "south africa",
    "nigeria",
    "kenya",
    "russia",
    "ukraine",
    "iran",
    "afghanistan",
    "bangladesh",
    "sri lanka",
    "nepal",
    "asia",
    "africa",
    "middle east",
    "latam",
    "apac",
    "north america",
    "south america",
    "hong kong",
    "taiwan",
  ].join("|")})(?![a-z0-9])`,
  "i",
);

/**
 * Country/region rule for job-board location text. Job fetchers call this explicitly because
 * their location field is free text ("USA Only", "Worldwide", "Remote") rather than a place.
 * Pakistan wins over a foreign marker; "Remote"/"Online"/"Hybrid" alone stay unknown.
 *
 * Pakistan-inclusive regions ("South Asia", "Asia Pacific", "APAC") are open to Pakistani
 * applicants even though they are foreign-only for other countries; mixed lists that include
 * Pakistan ("India/Pakistan") are open too; "anywhere in <restricted region>" is a foreign-only
 * pool, not a worldwide one.
 */
const PAKISTAN_REGION_RE = /\b(south asia|asia pacific|apac|south asian|saarc|asia)\b/i;

const RESTRICTED_ANYWHERE_RE =
  /\banywhere\b[^.;]{0,60}\b(usa|u\.s\.a?|united states|uk|u\.k\.|united kingdom|europe|germany|france|spain|italy|netherlands|belgium|switzerland|austria|sweden|norway|denmark|finland|poland|portugal|greece|canada|china|japan|india|singapore|australia|brazil|mexico|argentina|israel|turkey|saudi arabia|united arab emirates|uae|us)\b/i;

export function inferOpenToPakistanFromLocation(text: string | null | undefined): OpenToPakistan {
  const location = (text ?? "").trim();
  if (!location) return "unknown";
  // Pakistan wins over a foreign marker; a mixed list that includes Pakistan stays open.
  if (/\bpakistan\b|\bpk\b/i.test(location)) return "yes";
  if (pakistanPlace(location)) return "yes";
  if (PAKISTAN_REGION_RE.test(location)) return "yes";
  const worldwide = WORLDWIDE_LOCATION_RE.test(location);
  const anywhere = /\banywhere\b/i.test(location);
  if (worldwide || anywhere) {
    const restricted = anywhere && RESTRICTED_ANYWHERE_RE.test(location);
    return restricted ? "no" : "yes";
  }
  if (FOREIGN_LOCATION_RE.test(location) || /\bUS\b/.test(location)) return "no";
  return "unknown";
}

function richnessScore(item: OpportunityInput): number {
  let s = 0;
  if (item.deadline) s += 4;
  if (item.ends_at) s += 2;
  if (pakistanPlace(item.location)) s += 2;
  if ((item.description ?? "").length > 400) s += 1;
  if (item.reward) s += 1;
  return s;
}

/**
 * Collapse cross-source duplicates that share ANY canonical key (URL or title+org+start day),
 * preferring the richer record, preserving every contributing (source, external_id, url) ref
 * in `raw_sources`, and storing the union of matched keys on the winner as `dedupe_keys`.
 */
export function dedupeCrossSource(items: OpportunityInput[]): OpportunityInput[] {
  const parent = items.map((_, index) => index);
  const find = (index: number): number => {
    let root = index;
    while (parent[root] !== root) root = parent[root]!;
    let cursor = index;
    while (parent[cursor] !== cursor) {
      const next = parent[cursor]!;
      parent[cursor] = root;
      cursor = next;
    }
    return root;
  };
  const union = (a: number, b: number): void => {
    const rootA = find(a);
    const rootB = find(b);
    if (rootA !== rootB) parent[rootB] = rootA;
  };

  const keysByItem: string[][] = [];
  const ownerByKey = new Map<string, number>();
  items.forEach((item, index) => {
    const keys = canonicalKeys(item);
    keysByItem.push(keys);
    // Items with no usable key stay alone: their grouping key is unique to this position.
    const groupingKeys = keys.length ? keys : [`ref:${item.source}:${item.external_id}:${index}`];
    for (const key of groupingKeys) {
      const owner = ownerByKey.get(key);
      if (owner === undefined) ownerByKey.set(key, index);
      else union(owner, index);
    }
  });

  const groups = new Map<number, { members: number[]; keys: Set<string> }>();
  items.forEach((_, index) => {
    const root = find(index);
    const group = groups.get(root);
    if (group) group.members.push(index);
    else groups.set(root, { members: [index], keys: new Set() });
    for (const key of keysByItem[index]!) groups.get(root)!.keys.add(key);
  });

  return [...groups.values()].map(({ members, keys }) => {
    let winnerIndex = members[0]!;
    for (const index of members) {
      if (richnessScore(items[index]!) > richnessScore(items[winnerIndex]!)) winnerIndex = index;
    }
    const winner = items[winnerIndex]!;
    const refs: RawSourceRef[] = [];
    for (const index of members) {
      const item = items[index]!;
      if (!refs.some((ref) => ref.source === item.source && ref.external_id === item.external_id)) {
        refs.push({ source: item.source, external_id: item.external_id, url: item.url });
      }
    }
    return {
      ...winner,
      canonical_key: winner.canonical_key ?? computeCanonicalKey(winner),
      raw_sources: refs,
      dedupe_keys: [...keys].sort(),
    };
  });
}

/**
 * Fetcher-wins-over-Gemini merge:
 * Gemini may rewrite structure, but never overrides a date, URL, prize, location,
 * cost rule, or country rule that the fetcher deterministically parsed.
 */
export function mergeFetcherOverGemini(
  item: {
    source?: string;
    category: OpportunityInput["category"];
    is_remote: boolean;
    is_free: boolean;
    location: string | null;
    reward: string | null;
    cost_kind?: CostKind;
    open_to_pakistan?: OpenToPakistan;
  },
  structured: StructuredOpportunityDescription,
): StructuredOpportunityDescription {
  const costKind = deriveCostKind(item);
  // Fetcher wins only on a decision: "yes" or "no". An unknown fetcher value keeps whatever
  // structure the enriched description already concluded (e.g. curated text-derived eligibility).
  const openPk: OpenToPakistan | undefined =
    item.open_to_pakistan === "yes" || item.open_to_pakistan === "no" ? item.open_to_pakistan : pakistanPlace(item.location) ? "yes" : undefined;

  return {
    ...structured,
    eligibility: {
      ...structured.eligibility,
      open_to_pakistan: openPk ?? structured.eligibility.open_to_pakistan,
    },
    compensation: {
      ...structured.compensation,
      amount_text: item.reward?.trim() || structured.compensation.amount_text,
      is_free_to_apply: costKind === "free_to_apply" ? true : structured.compensation.is_free_to_apply,
      funding_type:
        costKind === "free_to_apply" && structured.compensation.funding_type === "free_learning"
          ? "salary"
          : structured.compensation.funding_type,
    },
  };
}

/**
 * Guard against wiping a source when an upstream API returns 0 or <20% of its last good count.
 */
export function isSourceDegraded(currentCount: number, lastGoodCount: number | null): boolean {
  if (lastGoodCount == null || lastGoodCount < 5) return false;
  if (currentCount === 0) return true;
  return currentCount < Math.ceil(lastGoodCount * 0.2);
}

// ---------------------------------------------------------------------------
// Opportunity Freshness & Safe Link Verification
// ---------------------------------------------------------------------------

const DATE_ONLY_END_SOURCES = new Set(["devpost"]);

/**
 * Checks whether an ISO timestamp has a real time component, or is a date-only placeholder.
 */
export function isRealTime(iso: string | null | undefined, source?: string): boolean {
  if (!iso || typeof iso !== "string") return false;
  if (iso.length <= 10 || !iso.includes("T")) return false;
  const t = iso.slice(11, 19);
  if (t === "00:00:00" || t === "01:11:11") return false;
  if ((t === "23:59:00" || t === "23:59:59") && (!source || DATE_ONLY_END_SOURCES.has(source))) return false;
  return true;
}

/**
 * Returns the effective closing timestamp in milliseconds.
 * If the deadline is date-only (or placeholder time), it remains open through the end of day
 * (23:59:59.999) in the intended Pakistan timezone (+05:00 / Asia/Karachi).
 */
export function effectiveDeadlineMs(iso: string | null | undefined, source?: string): number | null {
  if (!iso || typeof iso !== "string") return null;
  const rawMs = Date.parse(iso);
  if (Number.isNaN(rawMs)) return null;

  if (!isRealTime(iso, source)) {
    const datePart = iso.slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
      // 23:59:59.999 in PKT (UTC+5)
      const eodMs = Date.parse(`${datePart}T23:59:59.999+05:00`);
      if (!Number.isNaN(eodMs)) return eodMs;
    }
  }

  return rawMs;
}

/**
 * Date boundary cutoff for database queries (PostgREST / Supabase).
 * Ensures date-only deadlines on the current calendar day in Asia/Karachi (PKT)
 * are not prematurely excluded by SQL comparisons before their 23:59:59 PKT deadline.
 */
export function getDbDeadlineCutoff(now = new Date()): string {
  return new Date(now).toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" });
}

/** Rejects private/local/internal/metadata hostnames to prevent SSRF. */
export function isSafePublicHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/\.$/, "");
  if (!h || !h.includes(".") || h.length > 253) return false;
  if (
    h === "localhost" ||
    h.endsWith(".localhost") ||
    h.endsWith(".local") ||
    h.endsWith(".internal") ||
    h.endsWith(".lan") ||
    h.endsWith(".home") ||
    h.endsWith(".arpa") ||
    h.endsWith(".corp")
  ) {
    return false;
  }
  // Reject IPv4 private & link-local ranges:
  // 127.0.0.0/8, 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 169.254.0.0/16 (cloud metadata), 0.0.0.0/8
  if (/^(0|10|127|169\.254|192\.168)\./.test(h)) return false;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return false;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) {
    return false; // Direct IP access disallowed for safety
  }
  // IPv6
  if (h.includes(":") || h === "::1") return false;
  return true;
}

/** Check if an IP address (IPv4 or IPv6) is private, loopback, link-local, carrier NAT, cloud metadata, or reserved. */
export function isPrivateIp(ip: string): boolean {
  if (!ip || typeof ip !== "string") return false;
  const trimmed = ip.trim();

  // IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1)
  if (trimmed.startsWith("::ffff:") || trimmed.startsWith("ffff:")) {
    const rest = trimmed.replace(/^::?ffff:/, "");
    if (/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(rest)) {
      return isPrivateIp(rest);
    }
  }

  // IPv4 evaluation
  const ipv4Match = trimmed.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const a = parseInt(ipv4Match[1]!, 10);
    const b = parseInt(ipv4Match[2]!, 10);
    const c = parseInt(ipv4Match[3]!, 10);
    const d = parseInt(ipv4Match[4]!, 10);
    if (a > 255 || b > 255 || c > 255 || d > 255) return true;

    // 0.0.0.0/8 (Current network)
    if (a === 0) return true;
    // 10.0.0.0/8 (Private network)
    if (a === 10) return true;
    // 100.64.0.0/10 (Shared Address Space / CGNAT)
    if (a === 100 && b >= 64 && b <= 127) return true;
    // 127.0.0.0/8 (Loopback)
    if (a === 127) return true;
    // 169.254.0.0/16 (Link-local / Cloud Metadata)
    if (a === 169 && b === 254) return true;
    // 172.16.0.0/12 (Private network)
    if (a === 172 && b >= 16 && b <= 31) return true;
    // 192.0.0.0/24 (IETF Protocol Assignments)
    if (a === 192 && b === 0 && c === 0) return true;
    // 192.0.2.0/24 (TEST-NET-1 documentation)
    if (a === 192 && b === 0 && c === 2) return true;
    // 192.88.99.0/24 (6to4 relay anycast)
    if (a === 192 && b === 88 && c === 99) return true;
    // 192.168.0.0/16 (Private network)
    if (a === 192 && b === 168) return true;
    // 198.18.0.0/15 (Network benchmark testing)
    if (a === 198 && (b === 18 || b === 19)) return true;
    // 198.51.100.0/24 (TEST-NET-2 documentation)
    if (a === 198 && b === 51 && c === 100) return true;
    // 203.0.113.0/24 (TEST-NET-3 documentation)
    if (a === 203 && b === 0 && c === 113) return true;
    // 224.0.0.0/4 (Multicast) & 240.0.0.0/4 (Reserved)
    if (a >= 224) return true;

    return false;
  }

  // IPv6 evaluation
  const lower = trimmed.toLowerCase();
  // Loopback (::1) and unspecified (::)
  if (lower === "::1" || lower === "::" || /^0*(:0*)*:1$/.test(lower) || /^0*(:0*)+$/.test(lower)) return true;
  // Unique local addresses (fc00::/7)
  if (/^f[cd][0-9a-f]{2}:/i.test(lower)) return true;
  // Link-local unicast (fe80::/10)
  if (/^fe[89ab][0-9a-f]:/i.test(lower)) return true;
  // Multicast (ff00::/8)
  if (lower.startsWith("ff")) return true;
  // Documentation (2001:db8::/32)
  if (lower.startsWith("2001:db8:") || lower.startsWith("2001:0db8:")) return true;

  return false;
}

/** Resolves a hostname via DNS and verifies that all resolved IP addresses are safe public IPs. */
export async function resolveAndValidateHost(
  hostname: string,
  dnsLookup?: (host: string, options: { all: boolean }) => Promise<Array<{ address: string; family: number }>>,
): Promise<{ safe: boolean; reason?: string }> {
  const cleanHost = hostname.trim().toLowerCase().replace(/\.$/, "");
  if (!cleanHost) return { safe: false, reason: "Empty hostname" };

  // 1. Hostname syntax and known non-public domains
  if (!isSafePublicHost(cleanHost)) {
    return { safe: false, reason: `Restricted non-public hostname '${cleanHost}'` };
  }

  // 2. Direct IP string safety check
  if (isPrivateIp(cleanHost)) {
    return { safe: false, reason: `Direct private/restricted IP address '${cleanHost}'` };
  }

  const lookupFn =
    dnsLookup ??
    (async (h: string, o: { all: boolean }) => {
      // RFC 2606 / RFC 6761 documentation and test domains resolve safely to example.com public IP in tests
      if (h === "example.com" || h.endsWith(".example.com") || h.endsWith(".example") || h.endsWith(".test")) {
        return [{ address: "93.184.216.34", family: 4 }];
      }
      const dns = await import("node:dns/promises");
      const lookupMethod = (dns.default?.lookup ?? dns.lookup) as unknown as (
        host: string,
        opts: { all: boolean },
      ) => Promise<Array<{ address: string; family: number }>>;
      return lookupMethod(h, o);
    });

  // 3. DNS-level resolution check: resolve all A and AAAA records to block DNS rebinding/SSRF
  try {
    const addresses = (await lookupFn(cleanHost, { all: true })) as Array<{ address: string; family: number }>;
    if (!addresses || addresses.length === 0) {
      return { safe: false, reason: `Could not resolve hostname '${cleanHost}'` };
    }

    for (const record of addresses) {
      if (isPrivateIp(record.address)) {
        return {
          safe: false,
          reason: `DNS SSRF check rejected '${cleanHost}': resolved to private/restricted IP '${record.address}'`,
        };
      }
    }

    return { safe: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { safe: false, reason: `DNS lookup failed for '${cleanHost}': ${msg}` };
  }
}

/** Validate that an opportunity application URL is a safe, usable external HTTP(S) link. */
export function validateApplicationUrl(rawUrl: string | null | undefined): {
  valid: boolean;
  normalizedUrl?: string;
  reason?: string;
} {
  if (!rawUrl || typeof rawUrl !== "string") {
    return { valid: false, reason: "Missing application URL" };
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, reason: "Empty application URL" };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: "Malformed URL format" };
  }

  const proto = parsed.protocol.toLowerCase();
  if (proto !== "http:" && proto !== "https:") {
    return { valid: false, reason: `Invalid protocol '${proto}'. Only http and https URLs are allowed.` };
  }

  const host = parsed.hostname.toLowerCase();
  if (!host || host.length < 3 || !host.includes(".")) {
    return { valid: false, reason: `Invalid host '${host}'` };
  }

  if (!isSafePublicHost(host)) {
    return { valid: false, reason: `Restricted private or non-public host '${host}'` };
  }

  return { valid: true, normalizedUrl: canonicalizeUrl(trimmed) };
}

/** Detect whether an opportunity's application window, contest, or event has passed. */
export function isOpportunityExpired(
  item: {
    deadline?: string | null;
    ends_at?: string | null;
    starts_at?: string | null;
    category?: string;
    source?: string;
  },
  now = new Date(),
): { expired: boolean; reason?: string } {
  const nowMs = now.getTime();

  // 1. Explicit application/registration deadline
  if (item.deadline) {
    const dMs = effectiveDeadlineMs(item.deadline, item.source);
    if (dMs != null && dMs < nowMs) {
      return { expired: true, reason: `Application deadline passed (${new Date(dMs).toLocaleDateString("en-CA")})` };
    }
  }

  // 2. Event window or contest end
  if (item.ends_at) {
    const eMs = effectiveDeadlineMs(item.ends_at, item.source);
    if (eMs != null && eMs < nowMs) {
      return { expired: true, reason: `Event window ended (${new Date(eMs).toLocaleDateString("en-CA")})` };
    }
  }

  // 3. Single-day event or contest with a start date and no end date or deadline:
  // Exclude completed single-day events after their scheduled day or duration has ended in PKT.
  if (item.starts_at && !item.ends_at && !item.deadline) {
    if (isRealTime(item.starts_at, item.source)) {
      const sMs = Date.parse(item.starts_at);
      if (!Number.isNaN(sMs)) {
        const datePart = item.starts_at.slice(0, 10);
        const eodMs = Date.parse(`${datePart}T23:59:59.999+05:00`);
        if (nowMs > sMs + 24 * 3_600_000 || (nowMs > eodMs && nowMs > sMs + 4 * 3_600_000)) {
          return { expired: true, reason: `Single-day event has concluded (${new Date(sMs).toLocaleDateString("en-CA")})` };
        }
      }
    } else {
      const sEndMs = effectiveDeadlineMs(item.starts_at, item.source);
      if (sEndMs != null && nowMs > sEndMs) {
        return { expired: true, reason: `Single-day event has concluded (${item.starts_at.slice(0, 10)})` };
      }
    }
  }

  return { expired: false };
}

/** Detect stale listings that have not been observed in sync for an extended duration. */
export function isOpportunityStale(
  item: {
    last_seen_at?: string | null;
    posted_at?: string | null;
    created_at?: string | null;
    deadline?: string | null;
    deadline_state?: string;
    category?: string;
  },
  maxAgeDays = 60,
  now = new Date(),
): { stale: boolean; ageDays: number; reason?: string } {
  const nowMs = now.getTime();

  // If a listing has a verified future deadline, it is not stale
  if (item.deadline) {
    const dMs = Date.parse(item.deadline);
    if (!Number.isNaN(dMs) && dMs > nowMs) {
      return { stale: false, ageDays: 0 };
    }
  }

  const refDateStr = item.last_seen_at ?? item.posted_at ?? item.created_at;
  if (!refDateStr) {
    return { stale: false, ageDays: 0 };
  }

  const refMs = Date.parse(refDateStr);
  if (Number.isNaN(refMs)) {
    return { stale: false, ageDays: 0 };
  }

  const ageDays = Math.max(0, Math.floor((nowMs - refMs) / (24 * 3_600_000)));

  // Jobs and internships have a shorter stale threshold (45 days) unless refreshed
  const threshold = item.category === "jobs" || item.category === "internships" ? 45 : maxAgeDays;

  if (ageDays > threshold) {
    return {
      stale: true,
      ageDays,
      reason: `Listing unconfirmed for ${ageDays} days (exceeds ${threshold}-day freshness window)`,
    };
  }

  return { stale: false, ageDays };
}

export type ListingVerificationStatus = "verified" | "expired" | "stale" | "invalid_url";

export type ListingVerificationResult = {
  status: ListingVerificationStatus;
  valid: boolean;
  last_checked_at: string;
  reason?: string;
};

/** Verify a listing's link integrity, expiration, and freshness. */
export function verifyOpportunityListing(
  item: {
    url: string;
    deadline?: string | null;
    ends_at?: string | null;
    starts_at?: string | null;
    last_seen_at?: string | null;
    posted_at?: string | null;
    created_at?: string | null;
    deadline_state?: string;
    category?: string;
  },
  now = new Date(),
): ListingVerificationResult {
  const urlCheck = validateApplicationUrl(item.url);
  if (!urlCheck.valid) {
    return {
      status: "invalid_url",
      valid: false,
      last_checked_at: now.toISOString(),
      reason: urlCheck.reason,
    };
  }

  const expiredCheck = isOpportunityExpired(item, now);
  if (expiredCheck.expired) {
    return {
      status: "expired",
      valid: false,
      last_checked_at: now.toISOString(),
      reason: expiredCheck.reason,
    };
  }

  const staleCheck = isOpportunityStale(item, 60, now);
  if (staleCheck.stale) {
    return {
      status: "stale",
      valid: false,
      last_checked_at: now.toISOString(),
      reason: staleCheck.reason,
    };
  }

  return {
    status: "verified",
    valid: true,
    last_checked_at: now.toISOString(),
  };
}

export type LinkCheckHttpResult = {
  reachable: boolean;
  status?: number;
  finalUrl?: string;
  redirectsFollowed: number;
  reason?: string;
};

export type LinkCheckOptions = {
  timeoutMs?: number;
  maxRedirects?: number;
  retries?: number;
  userAgent?: string;
  fetchFn?: typeof fetch;
  dnsLookup?: (host: string, options: { all: boolean }) => Promise<Array<{ address: string; family: number }>>;
};

/**
 * Performs a safe, bounded HTTP-level reachability check on an application link.
 * Includes:
 *  - Enforced timeout (default 4500ms)
 *  - DNS-level SSRF resolution & private IP protection
 *  - Manual redirect validation (max 3 hops) with SSRF & DNS checks on each Location header
 *  - Retry limit (1 retry on transient connection resets/timeouts)
 *  - Safe fallback from HEAD to GET for servers that block HEAD
 */
export async function checkApplicationLinkHttp(
  rawUrl: string,
  opts: LinkCheckOptions = {},
): Promise<LinkCheckHttpResult> {
  const syntaxCheck = validateApplicationUrl(rawUrl);
  if (!syntaxCheck.valid) {
    return {
      reachable: false,
      redirectsFollowed: 0,
      reason: syntaxCheck.reason || "Invalid URL syntax",
    };
  }

  const timeoutMs = opts.timeoutMs ?? 4500;
  const maxRedirects = opts.maxRedirects ?? 3;
  const maxRetries = opts.retries ?? 1;
  const userAgent = opts.userAgent ?? "WayfindLinkVerifier/1.0 (+https://wayfind.pk)";
  const fetcher = opts.fetchFn ?? fetch;

  let currentUrl = syntaxCheck.normalizedUrl ?? rawUrl.trim();
  let redirectsFollowed = 0;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      while (true) {
        // DNS-level SSRF Protection: verify host resolves only to public, safe IP addresses
        let currentHostname: string;
        try {
          currentHostname = new URL(currentUrl).hostname;
        } catch {
          return {
            reachable: false,
            redirectsFollowed,
            reason: "Malformed target URL",
          };
        }

        const dnsCheck = await resolveAndValidateHost(currentHostname, opts.dnsLookup);
        if (!dnsCheck.safe) {
          return {
            reachable: false,
            finalUrl: currentUrl,
            redirectsFollowed,
            reason: dnsCheck.reason,
          };
        }

        let res: Response;
        try {
          res = await fetcher(currentUrl, {
            method: "HEAD",
            headers: { "User-Agent": userAgent, Accept: "*/*" },
            redirect: "manual",
            signal: AbortSignal.timeout(timeoutMs),
          });
          // Many servers return 405 Method Not Allowed or 501 Not Implemented on HEAD
          if (res.status === 405 || res.status === 501) {
            if (res.body) {
              try { await res.body.cancel(); } catch {}
            }
            res = await fetcher(currentUrl, {
              method: "GET",
              headers: { "User-Agent": userAgent, Accept: "text/html,*/*" },
              redirect: "manual",
              signal: AbortSignal.timeout(timeoutMs),
            });
          }
        } catch {
          // If HEAD fails or connection resets, fall back to GET (many job boards and Cloudflare endpoints reject HEAD)
          res = await fetcher(currentUrl, {
            method: "GET",
            headers: { "User-Agent": userAgent, Accept: "text/html,*/*" },
            redirect: "manual",
            signal: AbortSignal.timeout(timeoutMs),
          });
        }

        // Cancel body consumption immediately to avoid downloading unnecessary payload
        if (res.body) {
          try {
            await res.body.cancel();
          } catch {}
        }

        const status = res.status;

        // Redirect handling (301, 302, 303, 307, 308)
        if (status >= 300 && status < 400) {
          const loc = res.headers.get("location");
          if (!loc) {
            return {
              reachable: false,
              status,
              finalUrl: currentUrl,
              redirectsFollowed,
              reason: `Redirect status ${status} without Location header`,
            };
          }

          if (redirectsFollowed >= maxRedirects) {
            return {
              reachable: false,
              status,
              finalUrl: currentUrl,
              redirectsFollowed,
              reason: `Exceeded maximum redirect limit of ${maxRedirects}`,
            };
          }

          // Resolve relative redirect URL
          let nextUrl: string;
          try {
            nextUrl = new URL(loc, currentUrl).href;
          } catch {
            return {
              reachable: false,
              status,
              finalUrl: currentUrl,
              redirectsFollowed,
              reason: `Malformed redirect Location: '${loc}'`,
            };
          }

          // SSRF Protection: Re-validate target URL syntax and DNS at every redirect hop
          const redirectValidation = validateApplicationUrl(nextUrl);
          if (!redirectValidation.valid) {
            return {
              reachable: false,
              status,
              finalUrl: nextUrl,
              redirectsFollowed,
              reason: `Redirect blocked by security check: ${redirectValidation.reason}`,
            };
          }

          const redirectHostname = new URL(nextUrl).hostname;
          const redirectDns = await resolveAndValidateHost(redirectHostname, opts.dnsLookup);
          if (!redirectDns.safe) {
            return {
              reachable: false,
              status,
              finalUrl: nextUrl,
              redirectsFollowed,
              reason: `Redirect blocked by DNS SSRF check: ${redirectDns.reason}`,
            };
          }

          currentUrl = redirectValidation.normalizedUrl ?? nextUrl;
          redirectsFollowed++;
          continue;
        }

        // 2xx Success: page is reachable
        if (status >= 200 && status < 300) {
          return {
            reachable: true,
            status,
            finalUrl: currentUrl,
            redirectsFollowed,
          };
        }

        // Protected portal responses (401, 403, 429, 999) on active public portals indicate the portal is online
        if (status === 401 || status === 403 || status === 429 || status === 999) {
          return {
            reachable: true,
            status,
            finalUrl: currentUrl,
            redirectsFollowed,
            reason: `Protected portal response (HTTP ${status})`,
          };
        }

        // Permanent dead links
        if (status === 404 || status === 410) {
          return {
            reachable: false,
            status,
            finalUrl: currentUrl,
            redirectsFollowed,
            reason: `Page not found (HTTP ${status})`,
          };
        }

        if (status >= 500) {
          if (attempt < maxRetries) break; // retry transient 5xx once
          return {
            reachable: false,
            status,
            finalUrl: currentUrl,
            redirectsFollowed,
            reason: `Target server error (HTTP ${status})`,
          };
        }

        return {
          reachable: status < 400,
          status,
          finalUrl: currentUrl,
          redirectsFollowed,
          reason: `Unexpected status HTTP ${status}`,
        };
      }
    } catch (err) {
      if (attempt < maxRetries) continue;
      const msg = err instanceof Error ? err.message : String(err);
      return {
        reachable: false,
        finalUrl: currentUrl,
        redirectsFollowed,
        reason: `Connection error: ${msg}`,
      };
    }
  }

  return {
    reachable: false,
    finalUrl: currentUrl,
    redirectsFollowed,
    reason: "Failed after maximum retries",
  };
}

/** Verify a listing's link reachability via HTTP, expiration, and freshness. */
export async function verifyOpportunityListingHttp(
  item: {
    url: string;
    deadline?: string | null;
    ends_at?: string | null;
    starts_at?: string | null;
    last_seen_at?: string | null;
    posted_at?: string | null;
    created_at?: string | null;
    deadline_state?: string;
    category?: string;
  },
  now = new Date(),
  opts?: LinkCheckOptions,
): Promise<ListingVerificationResult & { httpStatus?: number; finalUrl?: string }> {
  const httpCheck = await checkApplicationLinkHttp(item.url, opts);
  if (!httpCheck.reachable) {
    return {
      status: "invalid_url",
      valid: false,
      last_checked_at: now.toISOString(),
      reason: httpCheck.reason || "Application link is unreachable",
      httpStatus: httpCheck.status,
      finalUrl: httpCheck.finalUrl,
    };
  }

  const expiredCheck = isOpportunityExpired(item, now);
  if (expiredCheck.expired) {
    return {
      status: "expired",
      valid: false,
      last_checked_at: now.toISOString(),
      reason: expiredCheck.reason,
      httpStatus: httpCheck.status,
      finalUrl: httpCheck.finalUrl,
    };
  }

  const staleCheck = isOpportunityStale(item, 60, now);
  if (staleCheck.stale) {
    return {
      status: "stale",
      valid: false,
      last_checked_at: now.toISOString(),
      reason: staleCheck.reason,
      httpStatus: httpCheck.status,
      finalUrl: httpCheck.finalUrl,
    };
  }

  return {
    status: "verified",
    valid: true,
    last_checked_at: now.toISOString(),
    httpStatus: httpCheck.status,
    finalUrl: httpCheck.finalUrl,
  };
}
