import type { OpportunityInput } from "../types";
import { composeDescription, decodeEntities, factDetails } from "../details";
import { politeText } from "./polite";
import { safeDate } from "./util";

/**
 * AtCoder upcoming contests table (https://atcoder.jp/contests/).
 * Checked atcoder.jp/robots.txt on 2026-11-27: /contests/ is allowed
 * (only /contests/starred/standings, submissions, clarifications are disallowed).
 */
export async function fetchAtCoder(
  opts: { fetchText?: (url: string) => Promise<string>; now?: Date } = {},
): Promise<OpportunityInput[]> {
  const fetchText = opts.fetchText ?? ((url: string) => politeText(url));
  const nowMs = (opts.now ?? new Date()).getTime();
  const html = await fetchText("https://atcoder.jp/contests/");

  const tableMatch = html.match(/id="contest-table-upcoming"[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/i);
  if (!tableMatch) return [];

  const rows = tableMatch[1]!.match(/<tr[\s\S]*?<\/tr>/gi) ?? [];
  const out: OpportunityInput[] = [];

  for (const row of rows) {
    const timeMatch = row.match(/<time[^>]*>([^<]+)<\/time>/i);
    const linkMatch = row.match(/<a\s+href="(\/contests\/([a-z0-9_-]+))"[^>]*>([\s\S]*?)<\/a>/i);
    if (!timeMatch || !linkMatch) continue;

    const rawTime = decodeEntities(timeMatch[1]!).trim().replace(" ", "T").replace(/([+-]\d{2})(\d{2})$/, "$1:$2");
    const start = safeDate(rawTime);
    if (!start || start.getTime() < nowMs) continue;

    const slug = linkMatch[2]!.trim();
    const title = decodeEntities(linkMatch[3]!.replace(/<[^>]+>/g, "")).trim();
    if (!title || !slug) continue;

    const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) =>
      decodeEntities(m[1]!.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")).trim(),
    );
    const durationRaw = cells[2] ?? "";
    const ratedRaw = cells[3] ?? "";
    const durMatch = durationRaw.match(/^(\d+):(\d+)$/);
    const durationMins = durMatch ? Number(durMatch[1]) * 60 + Number(durMatch[2]) : null;
    const endsAt = durationMins ? new Date(start.getTime() + durationMins * 60_000).toISOString() : null;
    const isBeginner = /\bbeginner\b|\babc\b/i.test(title);
    const isHeuristic = /\bheuristic\b|\bahc\b/i.test(title);
    const levelNote = isBeginner
      ? "Beginner-friendly rated round (AtCoder Beginner Contest)."
      : isHeuristic
        ? "Optimization / heuristic programming contest (AtCoder Heuristic Contest)."
        : ratedRaw && ratedRaw !== "-"
          ? `Rated range: ${ratedRaw}.`
          : "Open rated algorithmic programming contest on AtCoder.";

    out.push({
      source: "atcoder",
      external_id: slug,
      category: "competitions",
      title,
      organization: "AtCoder",
      description: composeDescription([
        {
          heading: "Eligibility",
          body: ["Online · Free · Open worldwide (free AtCoder account required)", levelNote],
        },
        {
          heading: "Format & Requirements",
          body: [
            durationRaw ? `Duration: ${durationRaw} (hh:mm)` : "Timed online programming contest",
            "Typical languages: C++, Python, Java, Rust, Go and more.",
          ],
        },
      ]),
      url: `https://atcoder.jp/contests/${slug}`,
      logo_url: null,
      location: "Online",
      is_remote: true,
      is_free: true,
      cost_kind: "free_programme",
      open_to_pakistan: "yes",
      deadline_state: "dated",
      reward: "Rating",
      tags: [
        "algorithms",
        "c++",
        "python",
        ...(isBeginner ? ["beginner friendly"] : []),
        ...(isHeuristic ? ["optimization"] : []),
      ],
      details: factDetails(
        [
          `Online · free · rated${durationRaw ? ` · ${durationRaw}` : ""}`,
          "On AtCoder",
          isBeginner ? "Beginner friendly" : null,
        ],
        { format: "Online", duration: durationRaw || undefined },
      ),
      starts_at: start.toISOString(),
      ends_at: endsAt,
      deadline: start.toISOString(),
      posted_at: null,
    } satisfies OpportunityInput);
  }

  return out;
}
