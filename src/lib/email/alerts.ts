import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sendMail, unsubscribeUrl } from "./mailer";
import { digestEmail, reminderEmail, type EmailListing } from "./templates";

const DAY = 86_400_000;
const DIGEST_GAP_MS = 20 * 3_600_000; // at most one digest per user per ~day
const DIGEST_LOOKBACK_MS = 3 * DAY; // ignore alerts older than this
const DIGEST_ITEMS = 8;
const REMINDER_WINDOW_MS = 3 * DAY;

type Opp = { id: string; title: string; organization: string | null; category: string | null; url: string; deadline: string | null };
type Recipient = { id: string; email: string | null; full_name: string | null; email_notifications: boolean | number | null; last_digest_at: string | null };

export type EmailRunResult = { sent: number; skipped: number; failed: number };

function maxPerRun(): number {
  // Gmail allows ~500 recipients a day; stay well under it per run.
  return Number(process.env.EMAIL_MAX_PER_RUN ?? 150);
}

function scoreFromTitle(title: string): number | null {
  const m = /^(\d{1,3})% match/i.exec(title);
  return m ? Number(m[1]) : null;
}
function cleanTitle(title: string): string {
  return title.replace(/^\d{1,3}% match:\s*/i, "");
}
function wantsEmail(r: Recipient | undefined): r is Recipient & { email: string } {
  return Boolean(r && r.email && r.email_notifications !== false && r.email_notifications !== 0);
}

async function loadRecipients(admin: SupabaseClient, ids: string[]): Promise<Map<string, Recipient>> {
  const out = new Map<string, Recipient>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await admin
      .from("profiles")
      .select("id, email, full_name, email_notifications, last_digest_at")
      .in("id", ids.slice(i, i + 200));
    if (error) throw error;
    for (const r of (data ?? []) as Recipient[]) out.set(r.id, r);
  }
  return out;
}

function one<T>(v: T | T[] | null | undefined): T | null {
  return Array.isArray(v) ? (v[0] ?? null) : (v ?? null);
}

/** Daily digest: unemailed "match" notifications from the last 3 days, one email per user. */
export async function sendDigests(admin: SupabaseClient, now = Date.now()): Promise<EmailRunResult> {
  const since = new Date(now - DIGEST_LOOKBACK_MS).toISOString();
  const { data, error } = await admin
    .from("notifications")
    .select("id, user_id, title, body, created_at, opportunity:opportunities(id, title, organization, category, url, deadline)")
    .is("emailed_at", null)
    .eq("type", "match")
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(3000);
  if (error) throw error;

  type Row = { id: string; user_id: string; title: string; body: string | null; opportunity: Opp | Opp[] | null };
  const byUser = new Map<string, Row[]>();
  for (const r of (data ?? []) as Row[]) {
    if (!one(r.opportunity)) continue;
    const list = byUser.get(r.user_id) ?? [];
    list.push(r);
    byUser.set(r.user_id, list);
  }
  const recipients = await loadRecipients(admin, [...byUser.keys()]);
  const res: EmailRunResult = { sent: 0, skipped: 0, failed: 0 };

  for (const [userId, rows] of byUser) {
    const who = recipients.get(userId);
    if (!wantsEmail(who)) {
      res.skipped++;
      continue;
    }
    if (who.last_digest_at && now - new Date(who.last_digest_at).getTime() < DIGEST_GAP_MS) {
      res.skipped++; // already had today's digest; these wait for tomorrow's
      continue;
    }
    if (res.sent >= maxPerRun()) break;

    const items: EmailListing[] = rows
      .map((r) => {
        const o = one(r.opportunity)!;
        return { title: o.title || cleanTitle(r.title), organization: o.organization, category: o.category, url: o.url, deadline: o.deadline, score: scoreFromTitle(r.title), reason: r.body };
      })
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
    const mail = digestEmail({ name: who.full_name, items: items.slice(0, DIGEST_ITEMS), total: items.length, unsubscribe: unsubscribeUrl(userId), now });
    try {
      await sendMail({ to: who.email, ...mail, unsubscribeUrl: unsubscribeUrl(userId) });
      const stamp = new Date(now).toISOString();
      const ids = rows.map((r) => r.id);
      for (let i = 0; i < ids.length; i += 200) {
        await admin.from("notifications").update({ emailed_at: stamp }).in("id", ids.slice(i, i + 200));
      }
      await admin.from("profiles").update({ last_digest_at: stamp }).eq("id", userId);
      res.sent++;
    } catch (e) {
      res.failed++;
      console.error("digest email failed", userId, String(e).slice(0, 200));
    }
  }
  return res;
}

/** Deadline reminders: saved (not yet applied) listings closing within 3 days, once per listing. */
export async function sendReminders(admin: SupabaseClient, now = Date.now()): Promise<EmailRunResult> {
  const { data, error } = await admin
    .from("saved_opportunities")
    .select("user_id, opportunity_id, status, reminded_at, opportunity:opportunities(id, title, organization, category, url, deadline)")
    .is("reminded_at", null)
    .eq("status", "saved")
    .limit(5000);
  if (error) throw error;

  type Row = { user_id: string; opportunity_id: string; opportunity: Opp | Opp[] | null };
  const byUser = new Map<string, Opp[]>();
  for (const r of (data ?? []) as Row[]) {
    const o = one(r.opportunity);
    if (!o?.deadline) continue;
    const left = new Date(o.deadline).getTime() - now;
    if (left <= 0 || left > REMINDER_WINDOW_MS) continue;
    const list = byUser.get(r.user_id) ?? [];
    list.push(o);
    byUser.set(r.user_id, list);
  }
  const recipients = await loadRecipients(admin, [...byUser.keys()]);
  const res: EmailRunResult = { sent: 0, skipped: 0, failed: 0 };

  for (const [userId, opps] of byUser) {
    const who = recipients.get(userId);
    if (!wantsEmail(who)) {
      res.skipped++;
      continue;
    }
    if (res.sent >= maxPerRun()) break;
    opps.sort((a, b) => new Date(a.deadline!).getTime() - new Date(b.deadline!).getTime());
    const mail = reminderEmail({
      name: who.full_name,
      items: opps.map((o) => ({ title: o.title, organization: o.organization, category: o.category, url: o.url, deadline: o.deadline })),
      unsubscribe: unsubscribeUrl(userId),
      now,
    });
    try {
      await sendMail({ to: who.email, ...mail, unsubscribeUrl: unsubscribeUrl(userId) });
      await admin
        .from("saved_opportunities")
        .update({ reminded_at: new Date(now).toISOString() })
        .eq("user_id", userId)
        .in("opportunity_id", opps.map((o) => o.id));
      res.sent++;
    } catch (e) {
      res.failed++;
      console.error("reminder email failed", userId, String(e).slice(0, 200));
    }
  }
  return res;
}

/** A sample digest built from a user's current top matches, for checking the setup. */
export async function sendTestEmail(admin: SupabaseClient, email: string): Promise<{ sent: boolean; reason?: string }> {
  const { data: prof } = await admin.from("profiles").select("id, full_name").eq("email", email).maybeSingle();
  if (!prof) return { sent: false, reason: "no Wayfind profile with that email" };
  const { data } = await admin
    .from("user_matches")
    .select("score, reasons, opportunity:opportunities(id, title, organization, category, url, deadline)")
    .eq("user_id", prof.id)
    .order("score", { ascending: false })
    .limit(5);
  type Row = { score: number; reasons: string[] | null; opportunity: Opp | Opp[] | null };
  const items: EmailListing[] = ((data ?? []) as Row[])
    .map((r) => ({ r, o: one(r.opportunity) }))
    .filter((x): x is { r: Row; o: Opp } => Boolean(x.o))
    .map(({ r, o }) => ({ title: o.title, organization: o.organization, category: o.category, url: o.url, deadline: o.deadline, score: r.score, reason: r.reasons?.[0] ?? null }));
  if (!items.length) return { sent: false, reason: "that user has no matches yet" };
  const mail = digestEmail({ name: prof.full_name, items, total: items.length, unsubscribe: unsubscribeUrl(prof.id) });
  await sendMail({ to: email, ...mail, subject: `[Test] ${mail.subject}`, unsubscribeUrl: unsubscribeUrl(prof.id) });
  return { sent: true };
}
