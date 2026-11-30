import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import nodemailer, { type Transporter } from "nodemailer";
import { SITE } from "@/lib/site";

// SMTP settings. Defaults are for Gmail with an App Password; any SMTP provider works
// (Brevo, Zoho, Resend SMTP...) by changing SMTP_HOST / SMTP_PORT.
//   SMTP_USER=you@gmail.com  SMTP_PASS=<16-letter app password>
//   EMAIL_FROM="Wayfind <you@gmail.com>"   (optional)
//   EMAIL_DRY_RUN=1                        (optional: log emails instead of sending)

export function emailConfigured(): boolean {
  return process.env.EMAIL_DRY_RUN === "1" || Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
}

let transport: Transporter | null = null;
function getTransport(): Transporter {
  if (transport) return transport;
  if (process.env.EMAIL_DRY_RUN === "1") {
    transport = nodemailer.createTransport({ jsonTransport: true });
  } else {
    const port = Number(process.env.SMTP_PORT ?? 465);
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST ?? "smtp.gmail.com",
      port,
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      pool: true,
      maxConnections: 2,
    });
  }
  return transport;
}

export type Mail = { to: string; subject: string; html: string; text: string; unsubscribeUrl?: string };

export async function sendMail(m: Mail) {
  const from = process.env.EMAIL_FROM ?? `${SITE.name} <${process.env.SMTP_USER ?? "alerts@example.com"}>`;
  const info = await getTransport().sendMail({
    from,
    to: m.to,
    subject: m.subject,
    html: m.html,
    text: m.text,
    headers: m.unsubscribeUrl
      ? { "List-Unsubscribe": `<${m.unsubscribeUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" }
      : undefined,
  });
  if (process.env.EMAIL_DRY_RUN === "1") console.log(`[email dry run] to=${m.to} subject="${m.subject}"`);
  return info;
}

// Unsubscribe links carry an HMAC of the user id, so nobody can unsubscribe someone else.
function unsubscribeSecret(): string {
  const s = process.env.EMAIL_UNSUBSCRIBE_SECRET ?? process.env.CRON_SECRET;
  if (!s) throw new Error("CRON_SECRET (or EMAIL_UNSUBSCRIBE_SECRET) is required for email links");
  return s;
}

export function unsubscribeToken(userId: string): string {
  return createHmac("sha256", unsubscribeSecret()).update(`unsubscribe:${userId}`).digest("base64url").slice(0, 32);
}

export function verifyUnsubscribeToken(userId: string, token: string): boolean {
  const expected = Buffer.from(unsubscribeToken(userId));
  const given = Buffer.from(token);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export function unsubscribeUrl(userId: string): string {
  const u = new URL("/api/email/unsubscribe", SITE.url);
  u.searchParams.set("u", userId);
  u.searchParams.set("t", unsubscribeToken(userId));
  return u.toString();
}
