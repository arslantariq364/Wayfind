import { politeJSON } from "./polite";

/**
 * Injection seam for fetchers in tests: the default goes through ./polite (robots + UA + pacing);
 * unit tests pass a mock so no live network is touched.
 */
export type FetchJson = (url: string, init?: { headers?: Record<string, string>; timeoutMs?: number; robots?: boolean; accept?: string }) => Promise<unknown>;

/** Real fetcher used by every source unless a test injects its own. */
export const defaultFetchJson: FetchJson = async (url, init) => politeJSON<unknown>(url, init);

/** Coerce a possibly-malformed API payload into an array; never let one bad record kill a source. */
export function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

/** Parse a date from an ISO string, epoch millis, or epoch seconds; invalid -> null (never throw). */
export function safeDate(value: string | number | Date | null | undefined): Date | null {
  if (value == null) return null;
  const d = value instanceof Date ? value : typeof value === "number" ? new Date(value) : new Date(String(value).trim());
  return Number.isNaN(d.getTime()) ? null : d;
}

/** ISO string of a parsed date, or null when the source gave an unusable date. */
export function safeIso(value: string | number | Date | null | undefined): string | null {
  const d = safeDate(value);
  return d ? d.toISOString() : null;
}

/** Only absolute http(s) URLs are usable as a listing link; javascript:/data:/relative -> null. */
export function safeHttpUrl(value: string | null | undefined): string | null {
  const t = (value ?? "").trim();
  if (!t) return null;
  try {
    const u = new URL(t);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return t;
  } catch {
    return null;
  }
}

/** True when the source's time budget elapsed; fetchers stop (and keep partial results) when so. */
export function pastBudget(startedAt: number, budgetMs: number): boolean {
  return Date.now() - startedAt > budgetMs;
}
