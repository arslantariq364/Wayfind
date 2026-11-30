import { BOT_UA, paceHost } from "./polite";

/** Plain JSON GET for documented official APIs (Remotive, Arbeitnow). Scrapers use ./polite. */
export async function getJSON<T>(url: string, init?: RequestInit, timeoutMs = 20_000, gapMs = 1_000): Promise<T> {
  const host = new URL(url).host;
  const run = async () => {
    const res = await fetch(url, {
      ...init,
      headers: { "User-Agent": BOT_UA, Accept: "application/json", ...init?.headers },
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
    return (await res.json()) as T;
  };
  return gapMs > 0 ? paceHost(host, gapMs, run) : run();
}
