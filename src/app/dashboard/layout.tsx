import { ChatbotHeaderButton, ChatbotProvider } from "@/components/dashboard/chatbot-provider";
import { MobileNav, Sidebar } from "@/components/dashboard/sidebar";
import { NotificationBell } from "@/components/dashboard/notification-bell";
import { DashboardHeader } from "@/components/dashboard/search-box";
import { ThemeToggle } from "@/components/theme-toggle";
import { UserAvatar } from "@/components/user-avatar";
import { getAllowedCategories } from "@/lib/categories";
import { getDailyInsightsUsed } from "@/lib/queries";
import { requireProfile } from "@/lib/session";
import type { Category } from "@/lib/types";
import Link from "next/link";

export default async function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  const { supabase, profile } = await requireProfile();
  const allowedCategories = getAllowedCategories(profile.preferred_categories);
  const allowedSet = new Set(allowedCategories);

  const [{ data: unreadRows }, insightsUsed] = await Promise.all([
    supabase
      .from("notifications")
      .select("id, opportunity:opportunities(category)")
      .eq("user_id", profile.id)
      .is("read_at", null),
    getDailyInsightsUsed(supabase, profile.id),
  ]);

  const unread = (unreadRows ?? []).filter((r) => {
    const opp = Array.isArray(r.opportunity) ? r.opportunity[0] : r.opportunity;
    const cat = (opp as { category?: Category } | null)?.category;
    return !cat || allowedSet.has(cat);
  }).length;
  const name = profile.full_name ?? profile.email ?? "You";
  const firstName = profile.full_name?.trim().split(/\s+/)[0] || "there";

  return (
    <ChatbotProvider
      firstName={firstName}
      plan={profile.plan}
      initialInsightsUsed={insightsUsed}
      allowedCategories={allowedCategories}
    >
      <div className="flex min-h-dvh">
        <Sidebar
          unread={unread}
          allowedCategories={allowedCategories}
          userId={profile.id}
          name={name}
          avatarUrl={profile.avatar_url}
          avatarPreset={profile.avatar_preset}
          plan={profile.plan}
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <DashboardHeader
            allowedCategories={allowedCategories}
            left={
              <MobileNav
                unread={unread}
                allowedCategories={allowedCategories}
                userId={profile.id}
                name={name}
                avatarUrl={profile.avatar_url}
                avatarPreset={profile.avatar_preset}
                plan={profile.plan}
              />
            }
            right={
              <>
                <ChatbotHeaderButton />
                <ThemeToggle className="size-10 rounded-xl border-0 bg-bg-subtle ring-1 ring-border" />
                <NotificationBell initialUnread={unread} allowedCategories={allowedCategories} />
                <span aria-hidden="true" className="mx-0.5 hidden h-7 w-px bg-border sm:block" />
                <Link
                  href="/dashboard/profile"
                  aria-label={`Profile (${name})`}
                  title={name}
                  className="flex items-center gap-2.5 rounded-xl p-0.5 transition-colors hover:bg-bg-subtle sm:pr-2.5"
                >
                  <UserAvatar seed={profile.id} name={name} avatarUrl={profile.avatar_url} preset={profile.avatar_preset} size={40} className="rounded-xl" />
                  <span className="hidden min-w-0 leading-tight xl:block">
                    <span className="block max-w-[140px] truncate text-sm font-medium">{name}</span>
                  </span>
                </Link>
              </>
            }
          />
          {/* Content area below the flush top header */}
          <main className="w-full min-w-0 flex-1 px-3 pb-10 pt-4 sm:px-4 lg:px-6 lg:pt-5">{children}</main>
        </div>
      </div>
    </ChatbotProvider>
  );
}
