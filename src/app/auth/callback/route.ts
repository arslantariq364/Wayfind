import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isProfileOnboarded } from "@/lib/types";

/** OAuth (Google / GitHub) and email-confirmation redirect target. */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = searchParams.get("next");
  const requestedNext =
    next && next.startsWith("/") && !next.startsWith("//") && next !== "/" ? next : null;

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("onboarded, skills, full_name, preferred_categories, resume_path, resume_summary")
          .eq("id", user.id)
          .maybeSingle();

        const onboarded = isProfileOnboarded(profile);

        // If user is already onboarded, never send them to /onboarding even if requestedNext was /onboarding
        const target =
          requestedNext && !(requestedNext === "/onboarding" && onboarded)
            ? requestedNext
            : onboarded
              ? "/dashboard"
              : "/onboarding";

        const res = NextResponse.redirect(`${origin}${target}`);
        if (onboarded) {
          res.cookies.set("wayfind_onboarded", "1", {
            path: "/",
            maxAge: 60 * 60 * 24 * 365,
            sameSite: "lax",
          });
        }
        return res;
      }
      return NextResponse.redirect(`${origin}/dashboard`);
    }
    return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(error.message)}`);
  }
  const err = searchParams.get("error_description") ?? "Sign-in was cancelled";
  return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(err)}`);
}
