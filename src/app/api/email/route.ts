import { NextResponse, type NextRequest } from "next/server";
import { sendDigests, sendReminders, sendTestEmail } from "@/lib/email/alerts";
import { emailConfigured } from "@/lib/email/mailer";
import { createAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

/**
 * Sends email alerts. Called by the scheduled sync workflow after matches refresh.
 *   GET /api/email?type=all|digest|reminders   (Authorization: Bearer CRON_SECRET)
 *   GET /api/email?type=test&to=<user email>     sends a sample digest to that user
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!emailConfigured()) {
    return NextResponse.json({ ok: true, skipped: "email not configured (set SMTP_USER and SMTP_PASS)" });
  }

  const type = request.nextUrl.searchParams.get("type") ?? "all";
  const admin = createAdminClient();
  try {
    if (type === "test") {
      const to = request.nextUrl.searchParams.get("to");
      if (!to) return NextResponse.json({ error: "add ?to=<email>" }, { status: 400 });
      return NextResponse.json({ ok: true, test: await sendTestEmail(admin, to) });
    }
    const out: Record<string, unknown> = { ok: true };
    if (type === "all" || type === "reminders") out.reminders = await sendReminders(admin);
    if (type === "all" || type === "digest") out.digest = await sendDigests(admin);
    return NextResponse.json(out);
  } catch (e) {
    console.error("email run failed", e);
    return NextResponse.json({ error: String(e).slice(0, 300) }, { status: 500 });
  }
}
