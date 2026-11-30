import { createHash } from "node:crypto";
import { canonicalizeUrl } from "../opportunity-trust";
import { BlockedError, DisallowedError, politeText, sitemapLocs } from "./polite";

export const MAX_SITEMAP_URLS_PER_RUN = 200;

export type SitemapTextFetcher = (url: string, opts?: { accept?: string; timeoutMs?: number }) => Promise<string>;

export type SitemapDiscoveryOptions = {
  indexUrl: string;
  childSitemapFilter: (url: string) => boolean;
  urlFilter: (url: string) => boolean;
  maxUrls?: number;
  seenHashes?: ReadonlySet<string>;
  fetchText?: SitemapTextFetcher;
  deadlineAt?: number;
};

export type SitemapDiscoveryResult = {
  urls: string[];
  skippedSeen: number;
  blockedCount: number;
  disallowedCount: number;
};

/** Deterministic 32-char SHA-256 hash of a canonicalized URL for `seen_urls` lookup. */
export function urlHash(url: string): string {
  const clean = canonicalizeUrl(url) || url.trim();
  return createHash("sha256").update(clean).digest("hex").slice(0, 32);
}

/**
 * Discover robots-allowed URLs from a sitemap index -> allow-listed child sitemaps,
 * skipping already-seen hashes and safely skipping blocked/disallowed paths.
 */
export async function discoverSitemapUrls(opts: SitemapDiscoveryOptions): Promise<SitemapDiscoveryResult> {
  const fetchText: SitemapTextFetcher = opts.fetchText ?? politeText;
  const maxUrls = Math.max(1, Math.min(MAX_SITEMAP_URLS_PER_RUN, opts.maxUrls ?? MAX_SITEMAP_URLS_PER_RUN));
  const urls: string[] = [];
  const addedHashes = new Set<string>();
  let skippedSeen = 0;
  let blockedCount = 0;
  let disallowedCount = 0;

  let indexXml = "";
  try {
    indexXml = await fetchText(opts.indexUrl, { accept: "application/xml,text/xml" });
  } catch (e) {
    if (e instanceof DisallowedError || (e as Error).name === "DisallowedError") disallowedCount++;
    else if (e instanceof BlockedError || (e as Error).name === "BlockedError") blockedCount++;
    else throw e;
    return { urls, skippedSeen, blockedCount, disallowedCount };
  }

  const childSitemaps = sitemapLocs(indexXml).filter((u) => opts.childSitemapFilter(u));
  for (const childUrl of childSitemaps) {
    if (urls.length >= maxUrls) break;
    if (opts.deadlineAt && Date.now() >= opts.deadlineAt) break;

    let xml: string;
    try {
      xml = await fetchText(childUrl, { accept: "application/xml,text/xml" });
    } catch (e) {
      if (e instanceof DisallowedError || (e as Error).name === "DisallowedError") {
        disallowedCount++;
        continue;
      }
      if (e instanceof BlockedError || (e as Error).name === "BlockedError") {
        blockedCount++;
        continue;
      }
      console.warn(`sitemap: child fetch failed for ${childUrl}:`, (e as Error).message);
      continue;
    }

    for (const loc of sitemapLocs(xml)) {
      if (urls.length >= maxUrls) break;
      let keep = false;
      try {
        keep = opts.urlFilter(loc);
      } catch (e) {
        if (e instanceof DisallowedError || (e as Error).name === "DisallowedError") {
          disallowedCount++;
          continue;
        }
        throw e;
      }
      if (!keep) continue;

      const hash = urlHash(loc);
      if (opts.seenHashes?.has(hash)) {
        skippedSeen++;
        continue;
      }
      if (addedHashes.has(hash)) continue;
      addedHashes.add(hash);
      urls.push(loc);
    }
  }

  return { urls, skippedSeen, blockedCount, disallowedCount };
}
