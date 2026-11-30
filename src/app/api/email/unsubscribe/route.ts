import { NextResponse, type NextRequest } from "next/server";
import { verifyUnsubscribeToken } from "@/lib/email/mailer";
import { esc } from "@/lib/email/templates";
import { SITE } from "@/lib/site";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

async function unsubscribe(request: NextRequest): Promise<boolean> {
  const u = request.nextUrl.searchParams.get("u") ?? "";
  const t = request.nextUrl.searchParams.get("t") ?? "";
  if (!/^[0-9a-f-]{8,64}$/i.test(u) || !t || !verifyUnsubscribeToken(u, t)) return false;
  const { error } = await createAdminClient().from("profiles").update({ email_notifications: false }).eq("id", u);
  if (error) throw error;
  return true;
}

function page(title: string, msg: string, status: number) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)} · ${esc(SITE.name)}</title></head>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#f4f7f5;font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;color:#16181c;padding:16px;">
<main style="max-width:420px;background:#fff;border:1px solid #e3e9e5;border-radius:18px;padding:28px;text-align:center;">
<h1 style="margin:0 0 8px;font-size:22px;">${esc(title)}</h1>
<p style="margin:0 0 20px;color:#5b6470;line-height:1.55;">${msg}</p>
<a href="${esc(SITE.url)}/dashboard/profile#notifications" style="display:inline-block;background:#16181c;color:#fff;text-decoration:none;padding:11px 20px;border-radius:999px;font-weight:700;">Email settings</a>
</main></body></html>`;
  return new NextResponse(html, { status, headers: { "content-type": "text/html; charset=utf-8" } });
}

// Link in the email footer.
export async function GET(request: NextRequest) {
  try {
    if (await unsubscribe(request)) {
      return page("You're unsubscribed", "You won't get Wayfind alert emails any more. You can turn them back on any time in your profile.", 200);
    }
    return page("Link not valid", "This unsubscribe link is broken or expired. You can turn emails off in your profile instead.", 400);
  } catch {
    return page("Something went wrong", "Please try again, or turn emails off in your profile.", 500);
  }
}

// One-click unsubscribe from the mail app (RFC 8058, List-Unsubscribe-Post).
export async function POST(request: NextRequest) {
  try {
    return (await unsubscribe(request)) ? new NextResponse(null, { status: 200 }) : new NextResponse(null, { status: 400 });
  } catch {
    return new NextResponse(null, { status: 500 });
  }
}
