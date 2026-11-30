import { createClient as createAnonClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import { redirect } from "next/navigation";
import { ContactSection } from "@/components/landing/contact-section";
import { CategoriesSection } from "@/components/landing/categories-section";
import { Hero } from "@/components/landing/hero";
import { HeroStage, RisingLayer } from "@/components/landing/hero-stage";
import { HowItWorksCanvas } from "@/components/landing/how-it-works-canvas";
import { Nav } from "@/components/landing/nav";
import { SourcesSection } from "@/components/landing/sources-section";
import { SiteFooter } from "@/components/landing/site-footer";
import { SmoothScroll } from "@/components/landing/smooth-scroll";
import { createClient } from "@/lib/supabase/server";
import type { PreviewItem } from "@/components/landing/feed-preview";
import {
  getDbDeadlineCutoff,
  isOpportunityExpired,
  isOpportunityStale,
} from "@/lib/opportunity-trust";
import { CATEGORIES, isProfileOnboarded, type Category, type Opportunity } from "@/lib/types";

/**
 * Categories shown in the hero's live preview, one real open listing each. Internships are left
 * out: today's internship feed (Arbeitnow) is mostly German-language ads, a poor first example
 * for students in Pakistan, while Events has real Pakistani university events.
 */
const PREVIEW_CATEGORIES: Category[] = ["hackathons", "events", "research", "competitions", "scholarships"];

type LandingData = { counts: Record<Category, number> | null; preview: PreviewItem[] | null };

async function loadLandingData(): Promise<LandingData> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return { counts: null, preview: null };
  {
    // Public data only, so a cookie-less anon client: the result is the same for every visitor
    // and can be cached across requests (see getLandingData below).
    const supabase = createAnonClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const timeout = new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), 4000));
    // "Open" means still open: deadline not passed and not already finished.
    const pktDateCutoff = getDbDeadlineCutoff();
    const open = <T extends { or: (f: string) => T }>(q: T) =>
      q.or(`deadline.is.null,deadline.gte.${pktDateCutoff}`).or(`ends_at.is.null,ends_at.gte.${pktDateCutoff}`);
    const [previewRows, ...counts] = await Promise.race([timeout, Promise.all([
      Promise.all(
        PREVIEW_CATEGORIES.map((c) =>
          open(
            supabase
              .from("opportunities")
              .select("id, title, organization, category, location, is_remote, tags")
              .eq("category", c)
              // At least two days left, so the preview never advertises something about to close.
              .or(`deadline.is.null,deadline.gt.${new Date(Date.now() + 2 * 86_400_000).toISOString()}`),
          )
            .order("deadline", { ascending: true, nullsFirst: false })
            .limit(15),
        ),
      ),
      ...CATEGORIES.map((c) =>
        open(supabase.from("opportunities").select("id", { count: "exact", head: true }).eq("category", c)),
      ),
    ])]);
    const map = Object.fromEntries(CATEGORIES.map((c, i) => [c, counts[i]?.count ?? 0])) as Record<Category, number>;
    const total = Object.values(map).reduce((a, b) => a + b, 0);
    // Per category: pick a globally accessible remote listing or the soonest closing open listing for students worldwide.
    const preview: PreviewItem[] = previewRows
      .flatMap((r) => {
        const rows = (r.data ?? []).filter(
          (o) =>
            !isOpportunityExpired(o as unknown as Opportunity).expired &&
            !isOpportunityStale(o as unknown as Opportunity).stale,
        );
        const pick =
          rows.find((o) => o.is_remote) ?? // open to students worldwide
          rows[0];
        return pick ? [pick] : [];
      })
      .map((o) => ({
        id: o.id,
        title: o.title,
        org: o.organization ?? "",
        cat: o.category,
        where: o.is_remote && !/online|remote/i.test(o.location ?? "") ? "Remote" : (o.location ?? "Online").split(",").slice(-2).join(",").trim(),
      }));
    if (total === 0) throw new Error("no data"); // don't cache an empty result
    return { counts: map, preview: preview.length >= 3 ? preview : null };
  }
}

/**
 * Listing counts + hero preview, shared by all visitors and refreshed at most every 5 minutes,
 * instead of 13 database queries on every page view. Listings only change on the 6/12-hourly
 * sync, so 5 minutes is plenty fresh. Failures (timeouts, empty DB) aren't cached.
 */
const cachedLandingData = unstable_cache(loadLandingData, ["landing-data-v1"], { revalidate: 300 });

async function getLandingData(): Promise<LandingData> {
  try {
    return await cachedLandingData();
  } catch {
    return { counts: null, preview: null };
  }
}

export default async function Home() {
  if (process.env.NEXT_PUBLIC_SUPABASE_URL) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("onboarded, skills, full_name, preferred_categories, resume_path, resume_summary")
        .eq("id", user.id)
        .maybeSingle();
      redirect(isProfileOnboarded(profile) ? "/dashboard" : "/onboarding");
    }
  }

  const { counts, preview } = await getLandingData();
  const total = counts ? Object.values(counts).reduce((a, b) => a + b, 0) : null;

  return (
    <div className="landing relative min-h-dvh overflow-x-clip">
      <Nav />
      <SmoothScroll />
      <main>
        <HeroStage>
          <Hero total={total} counts={counts} preview={preview} />
        </HeroStage>
        <RisingLayer>
          <HowItWorksCanvas signedIn={false} />
          <SourcesSection />
          <CategoriesSection counts={counts} total={total} />
          <ContactSection />
          <SiteFooter />
        </RisingLayer>
      </main>
    </div>
  );
}
