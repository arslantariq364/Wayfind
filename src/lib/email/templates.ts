// Email HTML: table layout with inline styles, because email clients ignore most CSS.
// Colours follow the site: ink #16181c, accent green #15803d, mint #e8f7ee.

import { SITE } from "@/lib/site";

export type EmailListing = {
  title: string;
  organization?: string | null;
  category?: string | null;
  url: string;
  deadline?: string | null;
  score?: number | null;
  reason?: string | null;
};

const INK = "#16181c";
const MUTED = "#5b6470";
const GREEN = "#15803d";
const MINT = "#e8f7ee";
const LINE = "#e3e9e5";

export function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const CATEGORY_LABEL: Record<string, string> = {
  internships: "Internship",
  jobs: "Job",
  research: "Research",
  hackathons: "Hackathon",
  scholarships: "Scholarship",
  courses: "Course",
  competitions: "Contest",
  events: "Event",
};

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Karachi" });
}

export function daysLeft(iso: string, now = Date.now()): number {
  return Math.max(0, Math.ceil((new Date(iso).getTime() - now) / 86_400_000));
}

function closesText(iso: string, now: number): string {
  const d = daysLeft(iso, now);
  if (d <= 0) return "Closes today";
  if (d === 1) return "Closes tomorrow";
  return `Closes in ${d} days`;
}

function layout(opts: { preheader: string; heading: string; intro: string; body: string; cta: { label: string; href: string }; footer: string }) {
  return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(opts.heading)}</title></head>
<body style="margin:0;padding:0;background:#f4f7f5;">
<span style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(opts.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f7f5;padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;">
  <tr><td style="padding:4px 4px 16px;">
    <table role="presentation" cellpadding="0" cellspacing="0"><tr>
      <td style="background:${INK};border-radius:10px;width:34px;height:34px;text-align:center;vertical-align:middle;color:#fff;font-weight:800;font-size:18px;">W</td>
      <td style="padding-left:10px;font-size:18px;font-weight:700;color:${INK};">${esc(SITE.name)}</td>
    </tr></table>
  </td></tr>
  <tr><td style="background:#ffffff;border:1px solid ${LINE};border-radius:18px;padding:28px 24px;">
    <h1 style="margin:0 0 8px;font-size:22px;line-height:1.3;color:${INK};">${esc(opts.heading)}</h1>
    <p style="margin:0 0 20px;font-size:15px;line-height:1.55;color:${MUTED};">${opts.intro}</p>
    ${opts.body}
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:24px;"><tr>
      <td style="background:${INK};border-radius:999px;"><a href="${esc(opts.cta.href)}" style="display:inline-block;padding:12px 22px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;">${esc(opts.cta.label)} &rarr;</a></td>
    </tr></table>
  </td></tr>
  <tr><td style="padding:16px 8px;font-size:12px;line-height:1.6;color:${MUTED};text-align:center;">${opts.footer}</td></tr>
</table>
</td></tr></table>
</body></html>`;
}

function row(l: EmailListing, now: number, kind: "match" | "reminder") {
  const meta = [l.organization, l.category ? (CATEGORY_LABEL[l.category] ?? l.category) : null].filter(Boolean).join(" · ");
  const badge =
    kind === "match" && typeof l.score === "number"
      ? `<td width="56" valign="top" style="padding-right:14px;"><div style="width:48px;height:48px;border-radius:999px;background:${MINT};border:2px solid ${GREEN};text-align:center;line-height:44px;font-size:15px;font-weight:800;color:${GREEN};">${l.score}</div></td>`
      : "";
  const when = l.deadline
    ? `<div style="margin-top:6px;font-size:13px;font-weight:600;color:${kind === "reminder" ? "#b45309" : GREEN};">${kind === "reminder" ? closesText(l.deadline, now) : `Deadline ${fmtDate(l.deadline)}`}</div>`
    : "";
  const reason = l.reason ? `<div style="margin-top:4px;font-size:13px;color:${MUTED};">${esc(l.reason)}</div>` : "";
  return `<tr><td style="padding:14px 0;border-top:1px solid ${LINE};">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${badge}
      <td valign="top">
        <a href="${esc(l.url)}" style="font-size:16px;font-weight:700;color:${INK};text-decoration:none;">${esc(l.title)}</a>
        ${meta ? `<div style="margin-top:2px;font-size:13px;color:${MUTED};">${esc(meta)}</div>` : ""}
        ${reason}${when}
      </td></tr></table>
  </td></tr>`;
}

function footer(unsubscribe: string, why: string) {
  const profile = `${SITE.url}/dashboard/profile#notifications`;
  return `${esc(why)}<br><a href="${esc(profile)}" style="color:${MUTED};">Email settings</a> &middot; <a href="${esc(unsubscribe)}" style="color:${MUTED};">Unsubscribe</a>`;
}

export function digestEmail(p: { name?: string | null; items: EmailListing[]; total: number; unsubscribe: string; now?: number }) {
  const now = p.now ?? Date.now();
  const first = (p.name ?? "").trim().split(/\s+/)[0];
  const n = p.total;
  const subject = n === 1 ? `New match for you: ${p.items[0].title}` : `${n} new opportunities match your profile`;
  const intro = `${first ? `Hi ${esc(first)}, here` : "Here"} ${n === 1 ? "is a new listing" : `are ${n} new listings`} that scored <b style="color:${GREEN};">70 or higher</b> against your profile.`;
  const body = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${p.items.map((l) => row(l, now, "match")).join("")}</table>${
    n > p.items.length ? `<p style="margin:12px 0 0;font-size:13px;color:${MUTED};">+ ${n - p.items.length} more on your dashboard.</p>` : ""
  }`;
  const html = layout({
    preheader: p.items.map((i) => i.title).slice(0, 3).join(" · "),
    heading: n === 1 ? "A new match for you" : `${n} new matches for you`,
    intro,
    body,
    cta: { label: "See all your matches", href: `${SITE.url}/dashboard` },
    footer: footer(p.unsubscribe, "You get this because email alerts are on in your Wayfind profile. At most one digest a day."),
  });
  const text = [
    `${n} new matches on ${SITE.name}`,
    "",
    ...p.items.map((l) => `- ${l.score != null ? `${l.score}% ` : ""}${l.title}${l.organization ? ` (${l.organization})` : ""}${l.deadline ? ` - deadline ${fmtDate(l.deadline)}` : ""}\n  ${l.url}`),
    "",
    `All matches: ${SITE.url}/dashboard`,
    `Unsubscribe: ${p.unsubscribe}`,
  ].join("\n");
  return { subject, html, text };
}

export function reminderEmail(p: { name?: string | null; items: EmailListing[]; unsubscribe: string; now?: number }) {
  const now = p.now ?? Date.now();
  const first = (p.name ?? "").trim().split(/\s+/)[0];
  const soonest = p.items[0];
  const subject =
    p.items.length === 1 ? `${closesText(soonest.deadline!, now)}: ${soonest.title}` : `${p.items.length} saved opportunities close soon`;
  const intro = `${first ? `Hi ${esc(first)}, ` : ""}${p.items.length === 1 ? "a listing you saved closes" : "listings you saved close"} <b style="color:#b45309;">within 3 days</b>. Apply before it's too late.`;
  const html = layout({
    preheader: subject,
    heading: p.items.length === 1 ? "Deadline coming up" : "Deadlines coming up",
    intro,
    body: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${p.items.map((l) => row(l, now, "reminder")).join("")}</table>`,
    cta: { label: p.items.length === 1 ? "Apply now" : "Open your saved list", href: p.items.length === 1 ? soonest.url : `${SITE.url}/dashboard/saved` },
    footer: footer(p.unsubscribe, "You saved these on Wayfind. We remind you once per listing."),
  });
  const text = [
    subject,
    "",
    ...p.items.map((l) => `- ${l.title}: ${closesText(l.deadline!, now)}\n  ${l.url}`),
    "",
    `Saved list: ${SITE.url}/dashboard/saved`,
    `Unsubscribe: ${p.unsubscribe}`,
  ].join("\n");
  return { subject, html, text };
}
