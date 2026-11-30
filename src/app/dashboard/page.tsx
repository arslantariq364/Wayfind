import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Compass, MapPin, PencilSimple, Timer } from "@phosphor-icons/react/dist/ssr";
import { CategoryIcon } from "@/components/category-icon";
import { CardGrid } from "@/components/dashboard/card-grid";
import { EmptyState } from "@/components/dashboard/empty-state";
import { buttonClass } from "@/components/ui/button";
import { UserAvatar } from "@/components/user-avatar";
import { CATEGORY_META, getAllowedCategories, isCategory } from "@/lib/categories";
import { getSavedMap, getTopMatches } from "@/lib/queries";
import { requireProfile } from "@/lib/session";
import type { Category } from "@/lib/types";
import { cn, daysUntil } from "@/lib/utils";

export const metadata: Metadata = { title: "For you" };

/**
 * Short home rows never end on a lone card: whatever the column count, cards that would sit
 * alone in an unfinished last row are hidden (2 columns: the odd one out; 3 columns: the
 * 1 or 2 left over). The first row always shows.
 */
const FULL_ROWS =
  "@[44rem]:@max-[66rem]:[&>*:nth-child(2n+3):last-child]:hidden @[66rem]:[&>*:nth-child(3n+4):nth-last-child(-n+2)]:hidden @[66rem]:[&>*:nth-child(3n+5):last-child]:hidden";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

export default async function DashboardHome({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = (await searchParams) ?? {};
  const rawCat = Array.isArray(sp.cat) ? sp.cat[0] : sp.cat;
  const { supabase, profile } = await requireProfile();
  const allowedCategories = getAllowedCategories(profile.preferred_categories);
  const selectedCat: Category | null =
    rawCat && isCategory(rawCat) && allowedCategories.includes(rawCat) ? rawCat : null;
  const primaryCat = selectedCat ?? allowedCategories[0]!;
  const [matches, saved] = await Promise.all([
    getTopMatches(supabase, profile.id, 300, profile),
    getSavedMap(supabase, profile.id, profile),
  ]);

  const first = profile.full_name?.split(" ")[0] ?? "there";
  const filteredMatches = selectedCat ? matches.filter((m) => m.category === selectedCat) : matches;
  const strong = filteredMatches.filter((m) => m.score >= 70);
  const allClosing = filteredMatches
    .filter((m) => (daysUntil(m.deadline) ?? Infinity) < 7)
    .sort((a, b) => +new Date(a.deadline!) - +new Date(b.deadline!));
  const byCat = allowedCategories.map((c) => ({ c, n: matches.filter((m) => m.category === c).length }));
  const activeCatCount = byCat.filter((b) => b.n).length;
  const maxCat = Math.max(1, ...byCat.map((b) => b.n));
  const savedCount = Object.keys(saved).length;

  // Deduplicate displayed listings across sections so the same card is not repeated back-to-back.
  const shownIds = new Set<string>();
  const topMatches = filteredMatches.slice(0, selectedCat ? 12 : 6);
  for (const m of topMatches) shownIds.add(m.id);

  const closingUnique = allClosing.filter((m) => !shownIds.has(m.id)).slice(0, 6);
  for (const m of closingUnique) shownIds.add(m.id);

  const categorySections = (selectedCat ? [] : allowedCategories)
    .map((c) => {
      const all = matches.filter((m) => m.category === c);
      const unique = all.filter((m) => !shownIds.has(m.id)).slice(0, 3);
      for (const m of unique) shownIds.add(m.id);
      return { c, total: all.length, items: unique };
    })
    .filter((s) => s.items.length > 0);

  const stats = [
    { label: selectedCat ? `${CATEGORY_META[selectedCat].short} matches` : "Matches", value: filteredMatches.length },
    { label: "Strong (70+)", value: strong.length },
    { label: "Closing soon", value: allClosing.length },
    { label: "Saved", value: savedCount },
  ];

  return (
    <div className="grid gap-8 sm:gap-10">
      {/* Welcome panel: who you are and where you stand, set apart from the card sections. */}
      <header className="@container relative overflow-hidden rounded-[1.75rem] border border-border/80 bg-surface/90 backdrop-blur-xl p-5 shadow-[0_4px_24px_-8px_rgba(0,0,0,0.06)] ring-1 ring-border/50 sm:p-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-2/3 bg-[radial-gradient(120%_100%_at_0%_0%,oklch(0.55_0.185_148/0.14),transparent_65%)] opacity-80"
        />
        <div className="relative flex flex-col gap-5 @[60rem]:flex-row @[60rem]:items-center @[60rem]:justify-between sm:gap-6">
          <div className="flex min-w-0 items-center gap-3.5 sm:gap-5">
            <div className="relative shrink-0">
              <UserAvatar
                seed={profile.id}
                name={profile.full_name ?? profile.email}
                avatarUrl={profile.avatar_url}
                preset={profile.avatar_preset}
                size={64}
                className="rounded-2xl ring-4 ring-surface shadow-sm"
              />
              <span aria-hidden="true" className="absolute -bottom-0.5 -right-0.5 size-3.5 rounded-full border-2 border-surface bg-accent" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-wider text-fg-subtle">{greeting()}</p>
              <h1 className="truncate text-2xl font-bold tracking-tight text-fg sm:text-3xl">{first}</h1>
              <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-fg-muted">
                <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-[11px] max-lg:text-xs font-semibold capitalize text-accent-ink ring-1 ring-accent/25">
                  {profile.user_type}
                </span>
                {profile.location && (
                  <span className="inline-flex items-center gap-1 font-medium text-fg-muted">
                    <MapPin size={13} className="text-accent-ink" aria-hidden="true" /> {profile.location}
                  </span>
                )}
                <span className="text-border-strong" aria-hidden="true">·</span>
                <span>
                  {matches.length
                    ? `${strong.length} strong matches across ${activeCatCount} ${activeCatCount === 1 ? "category" : "categories"}`
                    : "We are still collecting opportunities for you"}
                </span>
              </p>
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 @[60rem]:shrink-0">
            {stats.map((s) => {
              const isStrong = s.label.startsWith("Strong");
              return (
                <div
                  key={s.label}
                  className={cn(
                    "min-w-0 rounded-2xl border border-border/70 bg-bg-subtle/80 px-3.5 py-3 transition-all duration-200 hover:border-accent/40 hover:bg-surface sm:px-4",
                    isStrong && "border-accent/30 bg-accent-soft/30 shadow-2xs",
                  )}
                >
                  <dt className="truncate text-[11px] max-lg:text-xs font-medium text-fg-subtle">{s.label}</dt>
                  <dd className={cn(
                    "mt-1 font-mono text-xl font-bold leading-none tabular-nums sm:text-2xl",
                    isStrong ? "text-accent-ink" : "text-fg",
                  )}>
                    {s.value}
                  </dd>
                </div>
              );
            })}
          </dl>
        </div>
      </header>

      {/* Quick section filter strip on For You */}
      {allowedCategories.length > 1 && matches.length > 0 && (
        <nav
          aria-label="Filter For You by category section"
          className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-border bg-surface p-2 shadow-xs max-lg:flex-nowrap max-lg:overflow-x-auto max-lg:[scrollbar-width:none] max-lg:[&>*]:shrink-0 max-lg:[&::-webkit-scrollbar]:hidden"
        >
          <Link
            href="/dashboard"
            scroll={false}
            aria-current={!selectedCat ? "page" : undefined}
            className={cn(
              "inline-flex h-9 max-lg:h-11 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors",
              !selectedCat
                ? "bg-fg text-bg shadow-xs"
                : "text-fg-muted hover:bg-surface-2 hover:text-fg",
            )}
          >
            <span>All sections</span>
            <span className={cn("font-mono text-[11px] max-lg:text-xs tabular-nums", !selectedCat ? "text-bg/80" : "text-fg-subtle")}>
              {matches.length}
            </span>
          </Link>
          {byCat.map(({ c, n }) => {
            const active = selectedCat === c;
            return (
              <Link
                key={c}
                href={active ? "/dashboard" : `/dashboard?cat=${c}`}
                scroll={false}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex h-9 max-lg:h-11 items-center gap-1.5 rounded-xl px-3 text-xs font-medium transition-colors",
                  active
                    ? "bg-accent text-accent-fg shadow-xs"
                    : "text-fg-muted hover:bg-surface-2 hover:text-fg",
                )}
              >
                <CategoryIcon category={c} className="size-3.5 shrink-0" />
                <span>{CATEGORY_META[c].label}</span>
                <span
                  className={cn(
                    "rounded-md px-1.5 py-0.5 font-mono text-[10.5px] max-lg:text-xs tabular-nums",
                    active ? "bg-accent-fg/15 text-accent-fg" : "bg-surface-2 text-fg-subtle",
                  )}
                >
                  {n}
                </span>
              </Link>
            );
          })}
        </nav>
      )}

      {filteredMatches.length === 0 ? (
        <EmptyState
          title="No matches yet"
          body="Either the opportunity database has not been synced yet, or your profile is too narrow. Add more skills and interests, or browse a category directly."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Link href="/dashboard/profile" className={buttonClass("primary")}>
                Edit profile
              </Link>
              <Link href={`/dashboard/${primaryCat}`} className={buttonClass("outline")}>
                Browse {CATEGORY_META[primaryCat].label.toLowerCase()}
              </Link>
            </div>
          }
        />
      ) : (
        <div className="@container">
          <div className="grid gap-10 @[66rem]:grid-cols-[1fr_320px]">
            <div className="grid min-w-0 content-start gap-10 sm:gap-12 [&>section]:min-w-0 [&>section+section]:border-t [&>section+section]:border-border [&>section+section]:pt-8 sm:[&>section+section]:pt-10">
              <section aria-labelledby="sec-top-matches">
                <SectionHead
                  id="sec-top-matches"
                  icon={selectedCat ? <CategoryIcon category={selectedCat} className="size-[18px]" /> : <Compass size={18} weight="duotone" />}
                  title={selectedCat ? `Top ${CATEGORY_META[selectedCat].label.toLowerCase()} for you` : "Top matches"}
                  count={filteredMatches.length}
                  sub={
                    selectedCat
                      ? `${CATEGORY_META[selectedCat].blurb} Showing your highest-scoring matches.`
                      : allowedCategories.length === 1
                        ? `The highest-scoring ${CATEGORY_META[primaryCat].label.toLowerCase()} for you`
                        : "Each card shows its section badge at the top — or use the section pills above to filter"
                  }
                  action={
                    selectedCat ? (
                      <div className="flex items-center gap-2">
                        <Link
                          href="/dashboard"
                          scroll={false}
                          className="inline-flex h-9 items-center rounded-xl px-3 text-xs font-medium text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg max-lg:h-11"
                        >
                          Show all sections
                        </Link>
                        <Link
                          href={`/dashboard/${selectedCat}`}
                          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-surface px-3.5 text-[13px] font-medium text-fg max-lg:h-11 ring-1 ring-border transition-colors hover:bg-surface-2"
                        >
                          Open full {CATEGORY_META[selectedCat].label} feed <ArrowRight size={13} aria-hidden="true" />
                        </Link>
                      </div>
                    ) : undefined
                  }
                />
                <CardGrid items={topMatches} saved={saved} showCategory />
              </section>

              {closingUnique.length > 0 && (
                <section aria-labelledby="sec-closing">
                  <SectionHead
                    id="sec-closing"
                    icon={<Timer size={18} weight="duotone" />}
                    title="Closing this week"
                    count={closingUnique.length}
                    sub="More deadlines within 7 days not already shown above"
                  />
                  <CardGrid items={closingUnique} saved={saved} showCategory className={FULL_ROWS} />
                </section>
              )}

              {categorySections.map(({ c, total, items }) => (
                <section key={c} aria-labelledby={`sec-cat-${c}`}>
                  <SectionHead
                    id={`sec-cat-${c}`}
                    icon={<CategoryIcon category={c} className="size-[18px]" />}
                    title={`Best in ${CATEGORY_META[c].label.toLowerCase()}`}
                    count={total}
                    sub={CATEGORY_META[c].blurb}
                    action={
                      <Link
                        href={`/dashboard/${c}`}
                        className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-surface px-3.5 text-[13px] font-medium text-fg-muted max-lg:h-11 ring-1 ring-border transition-colors hover:bg-surface-2 hover:text-fg"
                      >
                        See all <ArrowRight size={13} aria-hidden="true" />
                      </Link>
                    }
                  />
                  <CardGrid items={items} saved={saved} className={FULL_ROWS} />
                </section>
              ))}
            </div>

            <aside className="grid content-start gap-4 @[40rem]:grid-cols-2 @[66rem]:sticky @[66rem]:top-24 @[66rem]:grid-cols-1 @[66rem]:self-start">
              <div className="rounded-[1.75rem] border border-border/80 bg-surface/90 backdrop-blur-md p-5 shadow-xs ring-1 ring-border/50">
                <div className="flex items-center justify-between border-b border-border/70 pb-3">
                  <h2 className="text-sm font-bold tracking-tight text-fg">Your profile</h2>
                  <Link
                    href="/dashboard/profile"
                    className="inline-flex h-8 max-lg:h-10 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-accent-ink hover:bg-accent-soft active:scale-95 transition-all"
                  >
                    <PencilSimple size={13} aria-hidden="true" /> Edit
                  </Link>
                </div>
                <p className="mt-4 font-bold text-fg leading-snug">{profile.current_level || profile.education || profile.full_name || "Complete your profile"}</p>
                {profile.education && profile.education !== profile.current_level && (
                  <p className="mt-0.5 text-xs text-fg-muted">{profile.education}</p>
                )}
                {profile.goals && <p className="mt-3 text-[13px] leading-relaxed text-fg-muted">{profile.goals}</p>}
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {profile.skills.slice(0, 12).map((s) => (
                    <span key={s} className="rounded-lg border border-accent/20 bg-accent-soft/50 px-2 py-0.5 text-[11px] max-lg:text-xs font-medium text-accent-ink transition-colors hover:bg-accent-soft">
                      {s}
                    </span>
                  ))}
                </div>
              </div>

              <div className="rounded-[1.75rem] border border-border/80 bg-surface/90 backdrop-blur-md p-5 shadow-xs ring-1 ring-border/50">
                <h2 className="border-b border-border/70 pb-3 text-sm font-bold tracking-tight text-fg">Matches by category</h2>
                <ul className="mt-4 grid gap-3">
                  {byCat.map(({ c, n }) => (
                    <li key={c}>
                      <Link href={`/dashboard/${c}`} className="group grid grid-cols-[18px_1fr_auto] items-center gap-2.5 rounded-lg py-0.5 transition-colors">
                        <CategoryIcon category={c} className="size-4 text-fg-subtle group-hover:text-accent-ink transition-colors" />
                        <span className="grid gap-1.5">
                          <span className="text-xs font-medium text-fg-muted group-hover:text-fg transition-colors">{CATEGORY_META[c].label}</span>
                          <span className="h-1.5 overflow-hidden rounded-full bg-surface-2 ring-1 ring-border/50">
                            <span className={cn("block h-full rounded-full bg-accent shadow-[0_0_8px_oklch(0.55_0.185_148/0.4)]")} style={{ width: `${(n / maxCat) * 100}%` }} />
                          </span>
                        </span>
                        <span className="font-mono text-xs font-semibold tabular-nums text-fg-subtle group-hover:text-accent-ink transition-colors">{n}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            </aside>
          </div>
        </div>
      )}
    </div>
  );
}

function SectionHead({
  id,
  icon,
  title,
  count,
  sub,
  action,
}: {
  id: string;
  icon: React.ReactNode;
  title: string;
  count?: number;
  sub?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3 sm:mb-6 sm:gap-4">
      <div className="flex min-w-0 items-center gap-3 sm:gap-3.5">
        <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent-ink ring-1 ring-accent/15 sm:size-11">
          {icon}
        </span>
        <div className="min-w-0">
          <h2 id={id} className="flex flex-wrap items-center gap-2 text-lg font-semibold tracking-tight sm:text-xl">
            <span>{title}</span>
            {count ? (
              <span className="rounded-full bg-surface-2 px-2 py-0.5 font-mono text-[11px] max-lg:text-xs font-medium tabular-nums text-fg-muted ring-1 ring-border">
                {count}
              </span>
            ) : null}
          </h2>
          {sub && <p className="mt-0.5 text-[13px] text-fg-muted">{sub}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}
