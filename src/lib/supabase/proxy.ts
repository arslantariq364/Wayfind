import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isProfileOnboarded } from "@/lib/types";

const PROTECTED = ["/dashboard", "/onboarding"];
const GUEST_ONLY = ["/login", "/signup"];

function redirectWithCookies(url: URL, source: NextResponse) {
  const redirectRes = NextResponse.redirect(url);
  source.cookies.getAll().forEach((cookie) => {
    redirectRes.cookies.set(cookie);
  });
  redirectRes.headers.set("Cache-Control", "private, no-cache, no-store, must-revalidate");
  return redirectRes;
}

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return response;
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;

  // 1. Logged-out users cannot access protected portal routes.
  // When visiting "/" they stay on the landing page.
  if (!user && PROTECTED.some((p) => path.startsWith(p))) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", path);
    return redirectWithCookies(url, response);
  }

  // 2. Logged-in users handling:
  if (user) {
    const isGuestPath = path === "/" || GUEST_ONLY.some((p) => path.startsWith(p));
    const isOnboardingPath = path.startsWith("/onboarding");
    const isDashboardPath = path.startsWith("/dashboard");

    if (isGuestPath || isOnboardingPath || isDashboardPath) {
      let onboarded = request.cookies.get("wayfind_onboarded")?.value === "1";

      if (!onboarded) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("onboarded, skills, full_name, preferred_categories, resume_path, resume_summary")
          .eq("id", user.id)
          .maybeSingle();

        onboarded = isProfileOnboarded(profile);

        if (onboarded) {
          response.cookies.set("wayfind_onboarded", "1", {
            path: "/",
            maxAge: 60 * 60 * 24 * 365,
            sameSite: "lax",
          });
        }
      }

      // Logged-in users never see landing page or login/signup.
      if (isGuestPath) {
        const url = request.nextUrl.clone();
        url.pathname = onboarded ? "/dashboard" : "/onboarding";
        url.search = "";
        return redirectWithCookies(url, response);
      }

      // Existing/onboarded users never see the onboarding page again until they logout.
      if (isOnboardingPath && onboarded) {
        const url = request.nextUrl.clone();
        url.pathname = "/dashboard";
        url.search = "";
        return redirectWithCookies(url, response);
      }

      // First-time users cannot access dashboard until onboarding is completed.
      if (isDashboardPath && !onboarded) {
        const url = request.nextUrl.clone();
        url.pathname = "/onboarding";
        url.search = "";
        return redirectWithCookies(url, response);
      }
    }
  }

  // Prevent bfcache / browser history cache from showing a stale pre-login landing page after signing in.
  if (path === "/" || GUEST_ONLY.some((p) => path.startsWith(p))) {
    response.headers.set("Cache-Control", "private, no-cache, no-store, must-revalidate");
  }

  return response;
}
