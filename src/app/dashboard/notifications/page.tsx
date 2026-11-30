import { Bell } from "@phosphor-icons/react/dist/ssr";
import type { Metadata } from "next";
import { EmptyState } from "@/components/dashboard/empty-state";
import { NotificationList } from "@/components/dashboard/notification-list";
import { getAllowedCategories } from "@/lib/categories";
import { requireProfile } from "@/lib/session";
import type { Category, Notification } from "@/lib/types";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  const { supabase, profile } = await requireProfile();
  const allowedSet = new Set(getAllowedCategories(profile.preferred_categories));
  const { data } = await supabase
    .from("notifications")
    .select("*, opportunity:opportunities(url, category)")
    .eq("user_id", profile.id)
    .order("created_at", { ascending: false })
    .limit(100);

  const items = (data ?? [])
    .filter((n) => {
      const opp = Array.isArray(n.opportunity) ? n.opportunity[0] : n.opportunity;
      const cat = (opp as { category?: Category } | null)?.category;
      return !cat || allowedSet.has(cat);
    })
    .map((n) => {
      const opp = Array.isArray(n.opportunity) ? n.opportunity[0] : n.opportunity;
      return {
        ...(n as Notification),
        url: (opp as { url?: string } | null)?.url ?? null,
        category: (opp as { category?: Category } | null)?.category ?? null,
      };
    });

  const unread = items.filter((n) => !n.read_at).length;

  return (
    <div className="grid gap-5">
      {/* Header panel, full width like the profile page */}
      <header className="relative overflow-hidden rounded-[22px] bg-surface px-5 py-6 shadow-[var(--shadow)] ring-1 ring-border md:px-8 md:py-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-2/3"
          style={{
            background:
              "radial-gradient(70% 120% at 100% 0%, color-mix(in oklab, var(--accent) 16%, transparent), transparent 70%)",
          }}
        />
        <div className="relative flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="flex items-start gap-4">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent-ink ring-1 ring-accent/20">
              <Bell size={22} weight="duotone" />
            </span>
            <div className="min-w-0">
              <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Notifications</h1>
              <p className="mt-1 max-w-2xl text-sm text-fg-muted">
                New listings that score 70 or higher for you. We also email you a daily digest (you can turn it off in your profile).
              </p>
            </div>
          </div>
          <p className="inline-flex w-fit items-center gap-2 rounded-xl bg-bg-subtle px-3 py-1.5 text-xs font-medium text-fg-muted ring-1 ring-border">
            <span className={unread ? "size-2 rounded-full bg-accent" : "size-2 rounded-full bg-border-strong"} />
            {unread ? `${unread} unread of ${items.length}` : items.length ? "All caught up" : "Nothing yet"}
          </p>
        </div>
      </header>

      {items.length ? (
        <NotificationList initial={items} />
      ) : (
        <EmptyState title="No notifications yet" body="When a new listing strongly matches your profile, it will show up here." />
      )}
    </div>
  );
}
