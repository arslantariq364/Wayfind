import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CategoryIcon } from "@/components/category-icon";
import { CardGrid } from "@/components/dashboard/card-grid";
import { EmptyState } from "@/components/dashboard/empty-state";
import { Filters } from "@/components/dashboard/filters";
import { buttonClass } from "@/components/ui/button";
import { CATEGORY_META, isCategory, isCategoryAllowed } from "@/lib/categories";
import { COURSE_MIN_MATCH_SCORE } from "@/lib/matching";
import { getSavedMap, listCategory } from "@/lib/queries";
import { requireProfile } from "@/lib/session";
import { cn } from "@/lib/utils";

export async function generateMetadata({ params }: PageProps<"/dashboard/[category]">): Promise<Metadata> {
  const { category } = await params;
  return { title: isCategory(category) ? CATEGORY_META[category].label : "Not found" };
}

export default async function CategoryPage({ params, searchParams }: PageProps<"/dashboard/[category]">) {
  const { category } = await params;
  if (!isCategory(category)) notFound();
  const sp = await searchParams;
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k]![0] : sp[k]) as string | undefined;

  const { supabase, profile } = await requireProfile();
  const meta = CATEGORY_META[category];

  if (!isCategoryAllowed(category, profile.preferred_categories)) {
    return (
      <div className="grid gap-6 sm:gap-8">
        <EmptyState
          title={`${meta.label} is not enabled for your portal`}
          body={`You haven't selected ${meta.label.toLowerCase()} in your portal preferences. Enable it in your profile settings to browse and match with ${meta.label.toLowerCase()}.`}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Link href="/dashboard/profile#categories" className={buttonClass("primary")}>
                Manage portal categories
              </Link>
              <Link href="/dashboard" className={buttonClass("outline")}>
                Back to For You
              </Link>
            </div>
          }
        />
      </div>
    );
  }

  const q = one("q")?.trim();
  const sort = one("sort");
  const rawMode = one("mode");
  const mode = rawMode === "remote" || rawMode === "onsite" ? rawMode : one("remote") ? "remote" : undefined;
  const free = !!one("free");
  const reward = !!one("reward");
  const strong = !!one("strong");
  const eligible = !!one("eligible");
  const local = !!one("local");
  const soon = !!one("soon");
  const hasFilters = Boolean(
    q || mode || free || reward || strong || eligible || local || soon || (sort && sort !== "match"),
  );

  const [result, saved] = await Promise.all([
    listCategory(supabase, profile, category, {
      q,
      sort: sort === "deadline" || sort === "newest" ? sort : "match",
      mode,
      free,
      reward,
      strong,
      eligible,
      local,
      soon,
      page: Number(one("page") ?? 1) || 1,
    }),
    getSavedMap(supabase, profile.id, profile),
  ]);

  const pageHref = (p: number) => {
    const s = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])));
    s.set("page", String(p));
    return `?${s.toString()}`;
  };

  return (
    <div className="grid gap-6 sm:gap-8">
      <header className="relative flex flex-col gap-4 rounded-[1.75rem] border border-border/80 bg-surface/90 p-5 backdrop-blur-xl shadow-2xs ring-1 ring-border/50 sm:flex-row sm:items-center sm:gap-5 sm:p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 rounded-[1.75rem] bg-[radial-gradient(ellipse_60%_60%_at_0%_0%,oklch(0.55_0.185_148/0.1),transparent_65%)]"
        />
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent-ink ring-1 ring-accent/25 shadow-2xs sm:size-14">
          <CategoryIcon category={category} className="size-7" weight="duotone" />
        </span>
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-fg md:text-3xl">{meta.label}</h1>
          <p className="mt-1 text-sm text-fg-muted">
            {category === "courses"
              ? `${meta.blurb} Only showing courses at ${COURSE_MIN_MATCH_SCORE}%+ match for your missing skills and goals.`
              : `${meta.blurb} Ranked by how well each one fits you.`}
          </p>
        </div>
      </header>

      <Suspense>
        <Filters category={category} total={result.total} />
      </Suspense>

      {result.items.length === 0 ? (
        <EmptyState
          title={
            hasFilters
              ? `No matching ${meta.label.toLowerCase()}`
              : category === "courses"
                ? "Your skills already cover our current courses"
                : `No open ${meta.label.toLowerCase()} right now`
          }
          body={
            hasFilters
              ? "Your current search or filter combination narrowed out every listing. Try removing a filter chip, broadening your search, or viewing all open listings in this category."
              : category === "courses"
                ? `We only show courses scoring ${COURSE_MIN_MATCH_SCORE}% or higher for your missing skills and learning goals — so we skip courses you don't need. Update your CV, skills, or goals anytime to refresh your course picks.`
                : "There are no open listings in this category right now. New listings are synced once a day — meanwhile, check your For You feed or browse another category."
          }
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {hasFilters && (
                <Link href={`/dashboard/${category}`} className={buttonClass("primary")}>
                  Clear all filters
                </Link>
              )}
              {!hasFilters && category === "courses" && (
                <Link href="/dashboard/profile" className={buttonClass("primary")}>
                  Review profile &amp; CV
                </Link>
              )}
              <Link href="/dashboard" className={buttonClass(hasFilters || category === "courses" ? "outline" : "primary")}>
                Back to For You
              </Link>
            </div>
          }
        />
      ) : (
        <CardGrid items={result.items} saved={saved} />
      )}

      {result.pages > 1 && (
        <nav className="flex flex-wrap items-center justify-center gap-1" aria-label="Pagination">
          {result.page > 1 && (
            <Link
              href={pageHref(result.page - 1)}
              scroll
              className="inline-flex h-9 max-lg:h-11 items-center rounded-xl px-3 text-xs font-medium text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
            >
              Previous
            </Link>
          )}
          {Array.from({ length: result.pages }, (_, i) => i + 1)
            .filter((p) => p === 1 || p === result.pages || Math.abs(p - result.page) <= 2)
            .map((p, i, arr) => (
              <span key={p} className="flex items-center gap-1">
                {i > 0 && p - arr[i - 1]! > 1 && <span className="px-1 text-fg-subtle" aria-hidden="true">…</span>}
                <Link
                  href={pageHref(p)}
                  scroll
                  aria-current={p === result.page ? "page" : undefined}
                  aria-label={`Page ${p}`}
                  className={cn(
                    "grid size-9 max-lg:size-11 place-items-center rounded-xl font-mono text-xs tabular-nums transition-colors",
                    p === result.page ? "bg-fg text-bg" : "text-fg-muted hover:bg-surface-2 hover:text-fg",
                  )}
                >
                  {p}
                </Link>
              </span>
            ))}
          {result.page < result.pages && (
            <Link
              href={pageHref(result.page + 1)}
              scroll
              className="inline-flex h-9 max-lg:h-11 items-center rounded-xl px-3 text-xs font-medium text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
            >
              Next
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}
