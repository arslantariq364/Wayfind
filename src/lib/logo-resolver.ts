import "server-only";

export type ResolvedLogo = {
  bytes: Uint8Array;
  contentType: string;
  sourceUrl: string;
};

type CacheEntry = {
  value: ResolvedLogo | null;
  expiresAt: number;
};

const HIT_TTL_MS = 24 * 60 * 60 * 1000;
const MISS_TTL_MS = 30 * 60 * 1000;
const MAX_CACHE_ENTRIES = 1000;
const MAX_IMAGE_BYTES = 512 * 1024;
const FETCH_TIMEOUT_MS = 4500;
const UA = "WayfindLogoResolver/1.0 (+https://wayfind.local)";

const MULTI_PART_TLDS = new Set([
  "co.uk", "org.uk", "ac.uk", "gov.uk", "me.uk",
  "edu.pk", "gov.pk", "org.pk", "com.pk",
  "ac.in", "edu.in", "gov.in", "co.in", "org.in",
  "com.au", "edu.au", "gov.au", "org.au",
  "co.jp", "ac.jp", "go.jp", "or.jp",
  "co.kr", "ac.kr", "go.kr", "or.kr",
  "edu.cn", "gov.cn", "com.cn", "org.cn",
  "edu.sa", "gov.sa", "com.sa",
  "edu.sg", "gov.sg", "com.sg",
  "co.nz", "ac.nz", "govt.nz",
  "com.br", "edu.br", "gov.br",
  "co.za", "ac.za", "gov.za",
  "com.mx", "edu.mx", "gob.mx",
  "com.tr", "edu.tr", "gov.tr",
]);

const GENERIC_ORG_WORDS = new Set([
  "the", "of", "and", "for", "in", "on", "at", "to", "a", "an",
  "university", "institute", "college", "school", "academy", "academies",
  "foundation", "trust", "government", "department", "ministry", "commission",
  "council", "program", "programme", "research", "science", "technology",
  "national", "international", "global", "world", "state", "higher", "education",
  "open", "opencourseware", "skill", "builder", "project", "center", "centre",
]);

const LOW_TRUST_TLDS = new Set(["xyz", "top", "buzz", "click", "gq", "tk", "ml", "cf", "ga"]);

const ALLOWED_IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
  "image/x-icon",
  "image/vnd.microsoft.icon",
  "image/svg+xml",
  "image/avif",
]);

const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<ResolvedLogo | null>>();

function getCached(key: string): { hit: boolean; value: ResolvedLogo | null } {
  const entry = cache.get(key);
  if (!entry) return { hit: false, value: null };
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return { hit: false, value: null };
  }
  return { hit: true, value: entry.value };
}

function setCached(key: string, value: ResolvedLogo | null) {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(key, {
    value,
    expiresAt: Date.now() + (value ? HIT_TTL_MS : MISS_TTL_MS),
  });
}

/** Rejects private/local/IP hostnames to prevent SSRF. */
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
    h.endsWith(".arpa")
  ) {
    return false;
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(":")) return false;
  if (!/^[a-z0-9.-]+$/.test(h)) return false;
  return true;
}

export function parsePublicHost(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  try {
    const u = new URL(rawUrl.startsWith("http") ? rawUrl : `https://${rawUrl}`);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (u.username || u.password) return null;
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    return isSafePublicHost(host) ? host : null;
  } catch {
    return null;
  }
}

/**
 * fetch() that follows redirects by hand and re-checks every hop with parsePublicHost, so a
 * public URL can't bounce the server to a private/internal address (SSRF via redirect).
 * The returned response's .url is the final, verified URL.
 */
async function fetchPublic(url: string, init: RequestInit, maxHops = 4): Promise<Response | null> {
  let current = url;
  for (let hop = 0; hop <= maxHops; hop++) {
    if (!parsePublicHost(current)) return null;
    const res = await fetch(current, { ...init, redirect: "manual" });
    if (res.status < 300 || res.status >= 400) {
      return res;
    }
    const location = res.headers.get("location");
    if (!location) return null;
    current = new URL(location, current).toString();
  }
  return null;
}

export function toRootDomain(host: string): string {
  const parts = host.toLowerCase().replace(/^www\./, "").split(".").filter(Boolean);
  if (parts.length <= 2) return parts.join(".");
  const lastTwo = parts.slice(-2).join(".");
  if (MULTI_PART_TLDS.has(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join(".");
  }
  return lastTwo;
}

function isAggregatorHost(host: string | null, source?: string | null): boolean {
  const s = (source ?? "").toLowerCase();
  if (s === "arbeitnow" || s === "remotive") return true;
  if (!host) return false;
  const root = toRootDomain(host);
  return root.startsWith("arbeitnow.") || root === "remotive.com";
}

/** Extracts the primary providing organization (e.g. "Google · Coursera" -> "Google"). */
function extractPrimaryOrg(org?: string | null): string | null {
  if (!org) return null;
  const first = org.split(/\s*[·|]\s*/)[0]?.trim() ?? "";
  return first.length >= 2 ? first : null;
}

function normalizeName(s: string): string {
  return s
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/\b(inc|llc|ltd|gmbh|ag|sa|bv|plc|corp|corporation|company|co|limited|technologies|technology|software|solutions|group|labs|lab)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Whole-word token matching so short names never falsely match unrelated prefixes
 * (e.g. "Meta" must NOT match "Metacritic", "CERN" must NOT match "Cerner").
 */
function namesLikelyMatch(query: string, candidate: string): boolean {
  const q = normalizeName(query);
  const c = normalizeName(candidate);
  if (!q || !c) return false;
  if (q === c) return true;

  const qTokens = q.split(" ").filter((t) => t.length > 1);
  const cTokens = c.split(" ").filter((t) => t.length > 1);
  if (!qTokens.length || !cTokens.length) return false;

  const cSet = new Set(cTokens);
  // Single-token org: require exact token match at the start (e.g. "DAAD" in "DAAD German Academic...")
  if (qTokens.length === 1) {
    return cTokens[0] === qTokens[0] || (cSet.has(qTokens[0]!) && cTokens.length <= 4);
  }

  const matched = qTokens.filter((t) => cSet.has(t)).length;
  return matched / qTokens.length >= 0.75;
}

/** Checks whether the listing's domain already belongs to the providing organization. */
function orgMatchesDomain(org: string, domain: string): boolean {
  const dom = domain.toLowerCase().replace(/^www\./, "");
  const domBase = dom.split(".")[0] ?? "";
  const domFull = dom.replace(/[^a-z0-9]/g, "");

  const words = org
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);

  // Acronym check (e.g. "Higher Education Commission" -> "hec", "Okinawa Institute of Science and Technology" -> "oist")
  const acronym = words
    .filter((w) => !["of", "and", "the", "for", "in"].includes(w))
    .map((w) => w[0])
    .join("");
  if (acronym.length >= 3 && (domBase === acronym || domBase.includes(acronym))) {
    return true;
  }

  // Compact brand match (e.g. "freeCodeCamp" -> "freecodecamp", "fast.ai" -> "fastai")
  const compact = words.join("");
  if (compact.length >= 4 && (domBase.includes(compact) || domFull.includes(compact))) {
    return true;
  }

  // Distinctive word token match (e.g. "Harvard University" -> "harvard" in "harvard.edu")
  const distinctive = words.filter((w) => w.length >= 3 && !GENERIC_ORG_WORDS.has(w));
  for (const w of distinctive) {
    if (domBase.includes(w) || (w.length >= 4 && dom.includes(w))) {
      return true;
    }
  }
  return false;
}

type ImageCandidate = ResolvedLogo & { width: number; height: number };

function readImageDimensions(bytes: Uint8Array, contentType: string): { width: number; height: number } {
  if (
    bytes.length >= 24 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return { width: view.getUint32(16, false), height: view.getUint32(20, false) };
  }
  if (contentType === "image/svg+xml") {
    return { width: 128, height: 128 };
  }
  if (bytes.length >= 22 && bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 1 && bytes[3] === 0) {
    const count = bytes[4]! | (bytes[5]! << 8);
    let maxW = 0;
    let maxH = 0;
    for (let i = 0; i < Math.min(count, 12); i++) {
      const off = 6 + i * 16;
      if (off + 2 > bytes.length) break;
      const w = bytes[off]! === 0 ? 256 : bytes[off]!;
      const h = bytes[off + 1]! === 0 ? 256 : bytes[off + 1]!;
      if (w > maxW) maxW = w;
      if (h > maxH) maxH = h;
    }
    if (maxW > 0) return { width: maxW, height: maxH };
  }
  if (bytes.length >= 900) return { width: 64, height: 64 };
  return { width: 16, height: 16 };
}

async function fetchVerifiedImage(url: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<ImageCandidate | null> {
  if (!parsePublicHost(url)) return null;
  try {
    const res = await fetchPublic(url, {
      headers: { "User-Agent": UA, Accept: "image/avif,image/webp,image/png,image/jpeg,image/svg+xml,image/*,*/*;q=0.5" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res?.ok) return null;
    if (res.url && !parsePublicHost(res.url)) return null;

    const rawType = (res.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
    if (!ALLOWED_IMAGE_TYPES.has(rawType)) return null;

    const declaredLen = Number(res.headers.get("content-length") ?? 0);
    if (declaredLen > MAX_IMAGE_BYTES) return null;

    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength < 50 || buf.byteLength > MAX_IMAGE_BYTES) return null;

    const headText = new TextDecoder().decode(buf.subarray(0, 64)).trimStart().toLowerCase();
    if (headText.startsWith("<!doctype") || headText.startsWith("<html")) return null;

    const { width, height } = readImageDimensions(buf, rawType);
    return {
      bytes: buf,
      contentType: rawType === "image/jpg" ? "image/jpeg" : rawType,
      sourceUrl: res.url || url,
      width,
      height,
    };
  } catch {
    return null;
  }
}

async function fetchGoogleFavicon(domain: string): Promise<ImageCandidate | null> {
  const url = `https://t2.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=${encodeURIComponent(`https://${domain}`)}&size=128`;
  return fetchVerifiedImage(url);
}

async function fetchDuckDuckGoFavicon(domain: string): Promise<ImageCandidate | null> {
  return fetchVerifiedImage(`https://icons.duckduckgo.com/ip3/${encodeURIComponent(domain)}.ico`);
}

/** Searches Clearbit's company autocomplete API for an organization's official domain. */
async function lookupClearbitDomain(org: string): Promise<string | null> {
  try {
    const res = await fetch(
      `https://autocomplete.clearbit.com/v1/companies/suggest?query=${encodeURIComponent(org)}`,
      { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(3500) },
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{ name?: string; domain?: string }>;
    for (const row of rows.slice(0, 5)) {
      if (!row.domain || !row.name) continue;
      const clean = parsePublicHost(row.domain);
      if (!clean) continue;
      const tld = clean.split(".").pop() ?? "";
      if (LOW_TRUST_TLDS.has(tld)) continue;
      if (namesLikelyMatch(org, row.name)) {
        return clean;
      }
    }
    return null;
  } catch {
    return null;
  }
}

async function queryWikipediaTitle(query: string): Promise<string[]> {
  const res = await fetch(
    `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=3&format=json`,
    { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(4000) },
  );
  if (!res.ok) return [];
  const json = (await res.json()) as { query?: { search?: Array<{ title: string }> } };
  return (json.query?.search ?? []).map((s) => s.title);
}

/**
 * Searches Wikipedia + Wikidata (authorized open knowledge base) for an organization's
 * official website (P856) and official Wikimedia logo image (P154 or page logo file).
 */
async function lookupWikipediaOrg(
  org: string,
): Promise<{ domain: string | null; wikimediaLogoUrl: string | null }> {
  try {
    let titles = await queryWikipediaTitle(org);
    // Single-word org names (e.g. "Meta") can land on a disambiguation/dictionary article; try organization context too.
    if (org.trim().split(/\s+/).length === 1) {
      const extra = await queryWikipediaTitle(`${org} company organization`);
      titles = [...new Set([...titles, ...extra])].slice(0, 4);
    }
    if (!titles.length) return { domain: null, wikimediaLogoUrl: null };

    const pageRes = await fetch(
      `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(titles.join("|"))}&prop=pageprops|images&ppprop=wikibase_item&imlimit=25&format=json`,
      { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(4000) },
    );
    if (!pageRes.ok) return { domain: null, wikimediaLogoUrl: null };
    const pageJson = (await pageRes.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            title?: string;
            pageprops?: { wikibase_item?: string };
            images?: Array<{ title: string }>;
          }
        >;
      };
    };

    const pages = Object.values(pageJson.query?.pages ?? {}).filter((p) => p.pageprops?.wikibase_item);
    // Preserve search ranking order
    pages.sort((a, b) => {
      const ia = titles.indexOf(a.title ?? "");
      const ib = titles.indexOf(b.title ?? "");
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });

    const qids = pages.map((p) => p.pageprops!.wikibase_item!).slice(0, 4);
    if (!qids.length) return { domain: null, wikimediaLogoUrl: null };

    const wdRes = await fetch(
      `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent(qids.join("|"))}&props=claims&format=json`,
      { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(4000) },
    );
    if (!wdRes.ok) return { domain: null, wikimediaLogoUrl: null };
    const wdJson = (await wdRes.json()) as {
      entities?: Record<
        string,
        {
          claims?: {
            P856?: Array<{ mainsnak?: { datavalue?: { value?: string } } }>;
            P154?: Array<{ mainsnak?: { datavalue?: { value?: string } } }>;
          };
        }
      >;
    };

    let domain: string | null = null;
    let logoTitle: string | null = null;

    // Pick the first ranked entity that actually has an official website (P856) or official logo (P154)
    for (const page of pages) {
      const qid = page.pageprops!.wikibase_item!;
      const claims = wdJson.entities?.[qid]?.claims;
      const rawSite = claims?.P856?.[0]?.mainsnak?.datavalue?.value;
      const rawLogo = claims?.P154?.[0]?.mainsnak?.datavalue?.value;
      const parsedSite = parsePublicHost(rawSite);
      if (!parsedSite && !rawLogo) continue;

      domain = parsedSite;
      if (rawLogo) {
        logoTitle = rawLogo.startsWith("File:") ? rawLogo : `File:${rawLogo}`;
      } else if (page.images?.length) {
        const match = page.images.find(
          (img) =>
            /\b(logo|crest|seal|emblem|insignia|wordmark)\b/i.test(img.title) &&
            !/commons-logo|wiki|oojs|edit|ambox|padlock|question_book/i.test(img.title) &&
            /\.(png|svg|jpe?g|webp)$/i.test(img.title),
        );
        if (match) logoTitle = match.title;
      }
      break;
    }

    let wikimediaLogoUrl: string | null = null;
    if (logoTitle) {
      const infoRes = await fetch(
        `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(logoTitle)}&prop=imageinfo&iiprop=url&iiurlwidth=160&format=json`,
        { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(4000) },
      );
      if (infoRes.ok) {
        const infoJson = (await infoRes.json()) as {
          query?: { pages?: Record<string, { imageinfo?: Array<{ thumburl?: string; url?: string }> }> };
        };
        const info = Object.values(infoJson.query?.pages ?? {})[0]?.imageinfo?.[0];
        wikimediaLogoUrl = info?.thumburl ?? info?.url ?? null;
      }
    }

    return { domain, wikimediaLogoUrl };
  } catch {
    return { domain: null, wikimediaLogoUrl: null };
  }
}

/** Extracts high-res apple-touch-icon / icon / logo URLs directly from an official website's HTML. */
async function fetchSiteDeclaredLogo(domain: string): Promise<ImageCandidate | null> {
  try {
    const base = `https://${domain}`;
    const res = await fetchPublic(base, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; WayfindBot/1.0)", Accept: "text/html" },
      signal: AbortSignal.timeout(4000),
    });
    if (!res?.ok) return null;
    const finalUrl = res.url && parsePublicHost(res.url) ? res.url : base;
    const html = (await res.text()).slice(0, 80_000);

    const candidates: Array<{ href: string; priority: number }> = [];

    for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
      const tag = m[0];
      const rel = tag.match(/rel=["']([^"']+)["']/i)?.[1]?.toLowerCase() ?? "";
      if (!rel.includes("icon")) continue;
      const href = tag.match(/href=["']([^"']+)["']/i)?.[1];
      if (!href || href.startsWith("data:")) continue;
      const sizes = tag.match(/sizes=["'](\d+)x\d+["']/i)?.[1];
      const px = sizes ? Number(sizes) : 0;
      const prio = (rel.includes("apple-touch-icon") ? 1000 : 100) + px;
      candidates.push({ href, priority: prio });
    }

    for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
      const tag = m[0];
      const src = tag.match(/src=["']([^"']+)["']/i)?.[1];
      if (!src || src.startsWith("data:")) continue;
      if (/logo/i.test(src) || /alt=["'][^"']*logo[^"']*["']/i.test(tag)) {
        candidates.push({ href: src, priority: 250 });
        if (candidates.length > 8) break;
      }
    }

    candidates.sort((a, b) => b.priority - a.priority);

    let best: ImageCandidate | null = null;
    for (const c of candidates.slice(0, 4)) {
      let resolved: string;
      try {
        resolved = new URL(c.href, finalUrl).toString();
      } catch {
        continue;
      }
      const img = await fetchVerifiedImage(resolved, 3500);
      if (!img) continue;
      if (Math.max(img.width, img.height) >= 32) return img;
      if (!best || img.bytes.byteLength > best.bytes.byteLength) best = img;
    }
    return best;
  } catch {
    return null;
  }
}

async function resolveForDomains(
  domains: string[],
  orgForUpgrade: string | null,
  prefetchedWikiLogo?: string | null,
): Promise<ImageCandidate | null> {
  const uniqueDomains = [...new Set(domains.filter(isSafePublicHost))];
  let bestSmall: ImageCandidate | null = null;

  // 1. Try Google's official faviconV2 service (size=128) in priority order (root domain BEFORE subdomain!)
  for (const d of uniqueDomains) {
    const img = await fetchGoogleFavicon(d);
    if (!img) continue;
    const dim = Math.max(img.width, img.height);
    if (dim >= 48) return img;
    if (!bestSmall || dim > Math.max(bestSmall.width, bestSmall.height) || img.bytes.byteLength > bestSmall.bytes.byteLength) {
      bestSmall = img;
    }
  }

  // 2. If a Wikimedia official logo was discovered during org lookup, prefer it over small favicons
  if (prefetchedWikiLogo) {
    const wikiImg = await fetchVerifiedImage(prefetchedWikiLogo);
    if (wikiImg && Math.max(wikiImg.width, wikiImg.height) >= 32) return wikiImg;
  }

  // 3. If the domain only returned a small icon (<48px, e.g. nu.edu.pk 16x16 or withgoogle.com 32x32),
  //    try upgrading via the providing organization's official domain or Wikimedia logo.
  if (orgForUpgrade && orgForUpgrade.length >= 2) {
    const cbDomain = await lookupClearbitDomain(orgForUpgrade);
    if (cbDomain && !uniqueDomains.includes(cbDomain)) {
      const cbImg = await fetchGoogleFavicon(toRootDomain(cbDomain));
      if (cbImg && Math.max(cbImg.width, cbImg.height) >= 48) return cbImg;
    }
    const wiki = await lookupWikipediaOrg(orgForUpgrade);
    if (wiki.wikimediaLogoUrl) {
      const wikiImg = await fetchVerifiedImage(wiki.wikimediaLogoUrl);
      if (wikiImg && Math.max(wikiImg.width, wikiImg.height) >= 32) return wikiImg;
    }
    if (wiki.domain && !uniqueDomains.includes(wiki.domain)) {
      const gImg = await fetchGoogleFavicon(toRootDomain(wiki.domain));
      if (gImg && Math.max(gImg.width, gImg.height) >= 48) return gImg;
    }
  }

  if (bestSmall && Math.max(bestSmall.width, bestSmall.height) >= 32) return bestSmall;

  // 4. Inspect the official website's own HTML icon/logo declarations
  for (const d of uniqueDomains.slice(0, 2)) {
    const direct = await fetchSiteDeclaredLogo(d);
    if (direct && Math.max(direct.width, direct.height) >= 32) return direct;
    if (direct && (!bestSmall || direct.bytes.byteLength > bestSmall.bytes.byteLength)) {
      bestSmall = direct;
    }
  }

  // 5. DuckDuckGo icon index fallback
  for (const d of uniqueDomains.slice(0, 2)) {
    const ddg = await fetchDuckDuckGoFavicon(d);
    if (ddg && Math.max(ddg.width, ddg.height) >= 32) return ddg;
    if (ddg && !bestSmall) bestSmall = ddg;
  }

  return bestSmall;
}

/** Resolves an organization's official logo dynamically by name via Clearbit + Wikipedia/Wikidata. */
async function resolveByOrganization(org: string): Promise<ImageCandidate | null> {
  const cbDomain = await lookupClearbitDomain(org);
  if (cbDomain) {
    const root = toRootDomain(cbDomain);
    const found = await resolveForDomains(root === cbDomain ? [root] : [root, cbDomain], null);
    if (found && Math.max(found.width, found.height) >= 32) return found;
  }

  const wiki = await lookupWikipediaOrg(org);
  if (wiki.wikimediaLogoUrl || wiki.domain) {
    const root = wiki.domain ? toRootDomain(wiki.domain) : null;
    const domains = wiki.domain
      ? root && root !== wiki.domain
        ? [root, wiki.domain]
        : [wiki.domain]
      : [];
    const found = await resolveForDomains(domains, null, wiki.wikimediaLogoUrl);
    if (found) return found;
  }

  return null;
}

async function resolveUncached(params: {
  url?: string | null;
  org?: string | null;
  source?: string | null;
}): Promise<ResolvedLogo | null> {
  const urlHost = parsePublicHost(params.url);
  const rootDomain = urlHost ? toRootDomain(urlHost) : null;
  const primaryOrg = extractPrimaryOrg(params.org);
  const aggregator = isAggregatorHost(urlHost, params.source);

  // Determine whether the URL belongs to the providing organization itself
  // (e.g. "Harvard University" on cs50.harvard.edu -> harvard.edu)
  // vs a separate host/platform (e.g. "Google · Coursera" on coursera.org,
  // "Camunda" on arbeitnow.com, "University of Cambridge" on gatescambridge.org,
  // or "University of FAST" without a URL).
  const urlMatchesOrg = Boolean(primaryOrg && rootDomain && !aggregator && orgMatchesDomain(primaryOrg, rootDomain));

  // Case 1: Providing organization differs from the hosting domain (or no URL) -> resolve the providing organization FIRST!
  if (primaryOrg && (!urlHost || !urlMatchesOrg)) {
    const orgLogo = await resolveByOrganization(primaryOrg);
    if (orgLogo) return orgLogo;
  }

  // Case 2: Resolve from the opportunity's official domain — ALWAYS prefer rootDomain over subdomain
  // so cs50.harvard.edu -> harvard.edu (Harvard crest, not edX) and ocw.mit.edu -> mit.edu (MIT logo)!
  if (urlHost) {
    const domains = rootDomain && rootDomain !== urlHost ? [rootDomain, urlHost] : [urlHost];
    const found = await resolveForDomains(domains, aggregator ? null : primaryOrg);
    if (found) return found;
  }

  return null;
}

export async function resolveOfficialLogo(params: {
  url?: string | null;
  org?: string | null;
  source?: string | null;
}): Promise<ResolvedLogo | null> {
  const urlHost = parsePublicHost(params.url);
  const rootDomain = urlHost ? toRootDomain(urlHost) : null;
  const org = params.org?.trim() || null;
  const source = params.source?.trim().toLowerCase() || "";

  const cacheKey = rootDomain || org
    ? `root:${rootDomain ?? ""}|host:${urlHost ?? ""}|org:${(org ?? "").toLowerCase()}|src:${source}`
    : "";

  if (!cacheKey) return null;

  const cached = getCached(cacheKey);
  if (cached.hit) return cached.value;

  const existing = inflight.get(cacheKey);
  if (existing) return existing;

  const task = resolveUncached({ url: params.url, org, source })
    .then((result) => {
      setCached(cacheKey, result);
      return result;
    })
    .finally(() => {
      inflight.delete(cacheKey);
    });

  inflight.set(cacheKey, task);
  return task;
}
