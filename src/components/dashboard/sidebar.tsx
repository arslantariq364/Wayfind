"use client";

// Dashboard sidebar: floating panel that collapses to an icon rail on lg+,
// and an accessible portalled drawer on mobile/tablet with focus trapping,
// Escape handling, background scroll locking, and focus restoration.

import {
  Bell,
  BookmarkSimple,
  CaretDown,
  CaretLeft,
  CaretRight,
  House,
  List,
  SignOut,
  SquaresFour,
  UserCircle,
  X,
} from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { CategoryIcon } from "@/components/category-icon";
import { LogoMark } from "@/components/logo";
import { UserAvatar } from "@/components/user-avatar";
import { CATEGORY_META } from "@/lib/categories";
import { onNotificationSync } from "@/lib/client-events";
import { SITE } from "@/lib/site";
import type { Category } from "@/lib/types";
import { useDialog } from "@/lib/use-dialog";
import { cn } from "@/lib/utils";

const SPRING = { type: "spring", stiffness: 380, damping: 32 } as const;

type NavItem = { href: string; label: string; icon: React.ReactNode; badge?: number };
type UserProps = { userId: string; name: string; avatarUrl?: string | null; avatarPreset?: string | null; plan: string };

// ---------------------------------------------------------------------------
// Collapsed state, remembered per browser (useSyncExternalStore keeps SSR safe).
// ---------------------------------------------------------------------------
const KEY = "wf-sidebar-collapsed";
const EVT = "wf-sidebar";
const subscribeCollapsed = (cb: () => void) => {
  window.addEventListener(EVT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVT, cb);
    window.removeEventListener("storage", cb);
  };
};
const readCollapsed = () => {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};
function setCollapsed(v: boolean) {
  try {
    localStorage.setItem(KEY, v ? "1" : "0");
  } catch {}
  window.dispatchEvent(new Event(EVT));
}
const noopSubscribe = () => () => {};

function useSyncedUnread(initialUnread: number) {
  const [prevInitial, setPrevInitial] = useState(initialUnread);
  const [unread, setUnread] = useState(initialUnread);
  if (prevInitial !== initialUnread) {
    setPrevInitial(initialUnread);
    setUnread(initialUnread);
  }
  useEffect(() => {
    return onNotificationSync((detail) => {
      if (detail.kind === "mark-all") setUnread(0);
      else if (detail.kind === "set-unread") setUnread(Math.max(0, detail.unread));
      else if (detail.kind === "mark-ids") setUnread((u) => Math.max(0, u - detail.ids.length));
    });
  }, []);
  return unread;
}

function useNav(unread: number, allowedCategories: Category[], compact = false) {
  const path = usePathname();
  const iconSize = compact ? 16 : 20;
  const main: NavItem[] = [
    { href: "/dashboard", label: "For you", icon: <House size={iconSize} /> },
    { href: "/dashboard/saved", label: "Saved", icon: <BookmarkSimple size={iconSize} /> },
    { href: "/dashboard/notifications", label: "Notifications", icon: <Bell size={iconSize} />, badge: unread },
  ];
  const cats: NavItem[] = allowedCategories.map((c) => ({
    href: `/dashboard/${c}`,
    label: CATEGORY_META[c].label,
    icon: <CategoryIcon category={c} className={compact ? "size-[15px]" : "size-[18px]"} />,
  }));
  const isActive = (href: string) => (href === "/dashboard" ? path === href : path.startsWith(href));
  return { main, cats, isActive, inExplore: cats.some((c) => isActive(c.href)) };
}

function ActivePill({ id, subtle = false }: { id: string; subtle?: boolean }) {
  return (
    <motion.span
      layoutId={id}
      transition={SPRING}
      className={cn(
        "absolute inset-0 rounded-xl",
        subtle
          ? "bg-accent-soft text-accent-ink ring-1 ring-accent/25"
          : "bg-accent-soft/85 shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-accent/30",
      )}
    />
  );
}

function Badge({ n, dot = false }: { n: number; dot?: boolean }) {
  if (!n) return null;
  if (dot) return <span aria-hidden="true" className="absolute right-2 top-2 size-2 rounded-full bg-accent ring-2 ring-surface" />;
  return (
    <span className="relative rounded-full bg-accent px-1.5 font-mono text-[10px] font-semibold leading-[18px] text-accent-fg max-lg:text-xs">
      {n > 99 ? "99+" : n}
    </span>
  );
}

function SectionLabel({
  children,
  collapsed,
  compact = false,
}: {
  children: React.ReactNode;
  collapsed: boolean;
  compact?: boolean;
}) {
  return (
    <p
      className={cn(
        "uppercase tracking-[0.11em] text-fg-subtle",
        compact ? "mb-1 px-2.5 text-xs font-medium" : "mb-2 text-[11px] font-medium",
        !compact && (collapsed ? "text-center" : "px-3"),
      )}
    >
      {children}
    </p>
  );
}

// ---------------------------------------------------------------------------
// Pieces shared by the desktop panel and the phone drawer
// ---------------------------------------------------------------------------
function MainLinks({
  unread,
  collapsed,
  compact = false,
  onNavigate,
  pillId,
}: {
  unread: number;
  collapsed: boolean;
  compact?: boolean;
  onNavigate?: () => void;
  pillId: string;
}) {
  const { main, isActive } = useNav(unread, [], compact);
  return (
    <div className={cn("grid", compact ? "gap-0.5" : "gap-1")}>
      {main.map((i) => {
        const active = isActive(i.href);
        const accessibleName = i.badge ? `${i.label} (${i.badge} unread)` : i.label;
        return (
          <Link
            key={i.href}
            href={i.href}
            onClick={onNavigate}
            aria-label={collapsed ? accessibleName : undefined}
            aria-current={active ? "page" : undefined}
            title={collapsed ? accessibleName : undefined}
            className={cn(
              "relative flex items-center rounded-xl transition-colors",
              compact
                ? "h-11 gap-2.5 px-2.5 text-[15px]"
                : collapsed
                  ? "h-11 justify-center text-[15px]"
                  : "h-11 gap-3 px-3 text-[15px]",
              active
                ? "font-semibold text-accent-ink"
                : "font-medium text-fg-muted hover:text-fg",
            )}
          >
            {active && <ActivePill id={pillId} subtle={compact} />}
            <span className="relative" aria-hidden="true">{i.icon}</span>
            {!collapsed && <span className="relative flex-1 truncate">{i.label}</span>}
            {!collapsed && <Badge n={i.badge ?? 0} />}
            {collapsed && <Badge n={i.badge ?? 0} dot />}
          </Link>
        );
      })}
    </div>
  );
}

function ExploreTree({
  unread,
  allowedCategories,
  compact = false,
  onNavigate,
  pillId,
}: {
  unread: number;
  allowedCategories: Category[];
  compact?: boolean;
  onNavigate?: () => void;
  pillId: string;
}) {
  const { cats, isActive, inExplore } = useNav(unread, allowedCategories, compact);
  const [open, setOpen] = useState(true);
  const listId = `${pillId}-explore-list`;
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={listId}
        className={cn(
          "relative flex w-full items-center rounded-xl transition-colors",
          compact ? "h-11 gap-2.5 px-2.5 text-[15px]" : "h-11 gap-3 px-3 text-[15px]",
          inExplore ? "font-medium text-fg" : "font-normal text-fg-muted hover:text-fg",
        )}
      >
        <SquaresFour size={compact ? 16 : 20} className="relative" aria-hidden="true" />
        <span className="relative flex-1 text-left">Explore</span>
        <motion.span animate={{ rotate: open ? 0 : -90 }} transition={SPRING} className="relative text-fg-subtle" aria-hidden="true">
          <CaretDown size={compact ? 12 : 13} weight="bold" />
        </motion.span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={listId}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ type: "spring", stiffness: 260, damping: 30 }}
            className="overflow-hidden"
          >
            <div
              className={cn(
                "relative grid gap-0.5 pb-1 pt-0.5",
                compact ? "ml-3.5 pl-2.5" : "ml-[21px] pl-4",
              )}
            >
              {/* tree trunk */}
              <span
                aria-hidden="true"
                className={cn(
                  "absolute left-0 top-0 w-px",
                  compact ? "bottom-[17px] bg-border" : "bottom-[21px] bg-border-strong",
                )}
              />
              {cats.map((c) => {
                const active = isActive(c.href);
                return (
                  <Link
                    key={c.href}
                    href={c.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "relative flex items-center rounded-xl transition-colors",
                      compact ? "h-11 gap-2.5 px-2.5 text-sm" : "h-10 gap-2.5 px-3 text-[13.5px]",
                      active
                        ? "font-semibold text-accent-ink"
                        : "font-medium text-fg-muted hover:text-fg",
                    )}
                  >
                    {/* elbow from the trunk */}
                    <span
                      aria-hidden="true"
                      className={cn(
                        "absolute top-0 h-1/2 rounded-bl-[7px] border-b border-l",
                        compact ? "-left-2.5 w-2 border-border" : "-left-4 w-3 border-border-strong",
                      )}
                    />
                    {active && <ActivePill id={pillId} subtle={compact} />}
                    <span className="relative opacity-75" aria-hidden="true">{c.icon}</span>
                    <span className="relative truncate">{c.label}</span>
                  </Link>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Collapsed rail: the Explore icon opens a flyout with the categories. */
function ExploreRail({
  unread,
  allowedCategories,
  pillId,
}: {
  unread: number;
  allowedCategories: Category[];
  pillId: string;
}) {
  const { cats, isActive, inExplore } = useNav(unread, allowedCategories);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="relative" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Explore categories"
        aria-expanded={open}
        aria-haspopup="menu"
        className={cn(
          "relative flex h-11 w-full items-center justify-center rounded-xl transition-colors",
          inExplore ? "text-fg" : "text-fg-muted hover:text-fg",
        )}
      >
        {inExplore && <ActivePill id={pillId} />}
        <SquaresFour size={20} className="relative" aria-hidden="true" />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, x: -6, scale: 0.98 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: -6, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 420, damping: 32 }}
            className="absolute left-full top-0 z-50 pl-3"
          >
            <div
              role="menu"
              aria-label="Opportunity categories"
              className="grid w-52 gap-0.5 rounded-2xl bg-surface p-1.5 shadow-[0_24px_60px_-20px_oklch(0.2_0.02_260/0.35)] ring-1 ring-border"
            >
              {cats.map((c) => {
                const active = isActive(c.href);
                return (
                  <Link
                    key={c.href}
                    href={c.href}
                    role="menuitem"
                    aria-current={active ? "page" : undefined}
                    onClick={() => setOpen(false)}
                    className={cn(
                      "relative flex h-9 items-center gap-2.5 rounded-xl px-3 text-[13.5px] transition-colors",
                      active ? "bg-accent-soft font-semibold text-accent-ink ring-1 ring-accent/30" : "text-fg-muted hover:text-fg",
                    )}
                  >
                    <span className="opacity-80" aria-hidden="true">{c.icon}</span>
                    {c.label}
                  </Link>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function ProfileCard({
  user,
  collapsed,
  compact = false,
  onNavigate,
}: {
  user: UserProps;
  collapsed: boolean;
  compact?: boolean;
  onNavigate?: () => void;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`Account menu for ${user.name}`}
        className={cn(
          "flex w-full items-center ring-1 ring-border transition-colors hover:bg-surface-2",
          collapsed
            ? "justify-center rounded-2xl p-1.5"
            : compact
              ? "gap-2 rounded-xl p-1.5 pr-2.5"
              : "gap-3 rounded-2xl p-2 pr-3",
        )}
      >
        <UserAvatar
          seed={user.userId}
          name={user.name}
          avatarUrl={user.avatarUrl}
          preset={user.avatarPreset}
          size={collapsed ? 40 : compact ? 32 : 42}
          className={compact ? "rounded-lg" : "rounded-xl"}
        />
        {!collapsed && (
          <>
            <span className="min-w-0 flex-1 text-left leading-tight">
              <span className={cn("block truncate text-fg", compact ? "text-sm font-medium" : "text-[15px] font-medium")}>
                {user.name}
              </span>
            </span>
            <motion.span animate={{ rotate: open ? 180 : 0 }} transition={SPRING} className="text-fg-subtle" aria-hidden="true">
              <CaretDown size={compact ? 12 : 14} weight="bold" />
            </motion.span>
          </>
        )}
      </button>
      <AnimatePresence>
        {open && (
          <>
            <button type="button" aria-label="Close account menu" className="fixed inset-0 z-40 cursor-default" onClick={() => setOpen(false)} />
            <motion.div
              role="menu"
              aria-label="Account actions"
              initial={{ opacity: 0, y: 6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.98 }}
              transition={{ type: "spring", stiffness: 420, damping: 32 }}
              className={cn(
                "absolute z-50 grid gap-0.5 rounded-2xl bg-surface p-1.5 shadow-[0_24px_60px_-20px_oklch(0.2_0.02_260/0.35)] ring-1 ring-border",
                collapsed ? "bottom-0 left-full ml-3 w-52" : compact ? "bottom-full left-0 mb-2 w-full" : "bottom-full left-0 mb-2 w-52",
              )}
            >
              <Link
                href="/dashboard/profile"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onNavigate?.();
                }}
                className={cn("flex items-center gap-2.5 rounded-xl px-3 text-sm text-fg-muted hover:bg-surface-2 hover:text-fg", compact ? "h-11" : "h-10")}
              >
                <UserCircle size={18} aria-hidden="true" /> Profile
              </Link>
              <form action="/auth/signout" method="post">
                <button
                  type="submit"
                  role="menuitem"
                  className={cn("flex w-full items-center gap-2.5 rounded-xl px-3 text-sm text-fg-muted hover:bg-surface-2 hover:text-fg", compact ? "h-11" : "h-10")}
                >
                  <SignOut size={18} aria-hidden="true" /> Sign out
                </button>
              </form>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Focuses the single visible dashboard search input (header search on For You, or page filter search on category pages). */
function focusHeaderSearch() {
  const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('input[data-dashboard-search="true"]'));
  const visible = inputs.find((el) => el.offsetParent !== null) ?? inputs[0];
  visible?.focus();
  visible?.select();
}

// ---------------------------------------------------------------------------
// Desktop panel
// ---------------------------------------------------------------------------
export function Sidebar({
  unread: initialUnread,
  allowedCategories,
  ...user
}: { unread: number; allowedCategories: Category[] } & UserProps) {
  const unread = useSyncedUnread(initialUnread);
  const collapsed = useSyncExternalStore(subscribeCollapsed, readCollapsed, () => false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        focusHeaderSearch();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <motion.aside
      initial={false}
      animate={{ width: collapsed ? 76 : 264 }}
      transition={{ type: "spring", stiffness: 300, damping: 34 }}
      aria-label="Sidebar navigation"
      className="sticky top-0 z-40 hidden h-dvh shrink-0 border-r border-border bg-surface text-fg lg:block"
    >
      <div className="relative flex h-full flex-col">
        {/* Collapse handle on the edge */}
        <button
          type="button"
          onClick={() => setCollapsed(!collapsed)}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
          className="absolute -right-3.5 top-[18px] z-10 grid size-7 place-items-center rounded-full bg-surface text-fg-muted shadow-xs ring-1 ring-border-strong transition-colors hover:bg-surface-2 hover:text-fg"
        >
          {collapsed ? <CaretRight size={11} weight="bold" /> : <CaretLeft size={11} weight="bold" />}
        </button>

        {/* Logo bar aligned flush with the 64px top header */}
        <Link
          href="/dashboard"
          aria-label={`${SITE.name} home`}
          className={cn("flex h-16 shrink-0 items-center gap-2.5 border-b border-border", collapsed ? "justify-center" : "px-5")}
        >
          <LogoMark className="size-8 rounded-[0.6rem] ring-1 ring-border" />
          <AnimatePresence initial={false}>
            {!collapsed && (
              <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="text-[17px] font-semibold tracking-tight">
                {SITE.name}
              </motion.span>
            )}
          </AnimatePresence>
        </Link>

        {/* Links */}
        <nav
          aria-label="Dashboard navigation"
          className={cn(
            "mt-4 min-h-0 flex-1",
            collapsed ? "overflow-visible px-2.5" : "overflow-y-auto px-3.5",
          )}
        >
          <SectionLabel collapsed={collapsed}>Main</SectionLabel>
          <MainLinks unread={unread} collapsed={collapsed} pillId="nav-active" />
          <div className="my-5 h-px bg-border" />
          <SectionLabel collapsed={collapsed}>{collapsed ? "More" : "Explore"}</SectionLabel>
          {collapsed ? (
            <ExploreRail unread={unread} allowedCategories={allowedCategories} pillId="nav-active" />
          ) : (
            <ExploreTree unread={unread} allowedCategories={allowedCategories} pillId="nav-active" />
          )}
        </nav>

        {/* Profile */}
        <div className={cn("shrink-0 border-t border-border py-3", collapsed ? "px-2.5" : "px-3.5")}>
          <ProfileCard user={user} collapsed={collapsed} />
        </div>
      </div>
    </motion.aside>
  );
}

// ---------------------------------------------------------------------------
// Phone / tablet drawer (accessible dialog + focus trap + scroll lock + Escape)
// ---------------------------------------------------------------------------
export function MobileNav({
  unread: initialUnread,
  allowedCategories,
  ...user
}: { unread: number; allowedCategories: Category[] } & UserProps) {
  const unread = useSyncedUnread(initialUnread);
  const [open, setOpen] = useState(false);
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);

  // Close when the route changes by any means (links, back/forward).
  const pathname = usePathname();
  const [prevPath, setPrevPath] = useState(pathname);
  if (prevPath !== pathname) {
    setPrevPath(pathname);
    if (open) setOpen(false);
  }

  useDialog({
    open,
    onClose: close,
    containerRef: drawerRef,
    initialFocusRef: closeBtnRef,
    returnFocusRef: triggerRef,
    lockScroll: true,
    trapFocus: true,
    restoreFocus: true,
  });

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open navigation menu"
        aria-expanded={open}
        aria-controls="mobile-dashboard-nav"
        className="grid size-10 shrink-0 place-items-center rounded-xl bg-bg-subtle text-fg-muted ring-1 ring-border transition-colors hover:text-fg lg:hidden"
      >
        <List size={18} />
      </button>
      {mounted &&
        createPortal(
          <AnimatePresence>
            {open && (
              <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Dashboard navigation">
                <motion.div
                  className="absolute inset-0 bg-black/30 backdrop-blur-[1.5px]"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={close}
                />
                <motion.div
                  ref={drawerRef}
                  id="mobile-dashboard-nav"
                  tabIndex={-1}
                  initial={{ x: "-100%" }}
                  animate={{ x: 0 }}
                  exit={{ x: "-100%" }}
                  transition={{ type: "spring", stiffness: 300, damping: 32 }}
                  className="absolute inset-y-0 left-0 flex w-[min(85vw,300px)] flex-col border-r border-border bg-surface text-fg shadow-[0_24px_60px_-20px_oklch(0.2_0.02_260/0.35)] outline-none"
                >
                  <div className="flex h-16 shrink-0 items-center justify-between border-b border-border px-3.5">
                    <Link href="/dashboard" onClick={close} className="flex h-11 items-center gap-2">
                      <LogoMark className="size-7 rounded-[0.55rem] ring-1 ring-border" />
                      <span className="text-[17px] font-semibold tracking-tight">{SITE.name}</span>
                    </Link>
                    <button
                      ref={closeBtnRef}
                      type="button"
                      onClick={close}
                      aria-label="Close navigation menu"
                      className="grid size-11 place-items-center rounded-xl text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
                    >
                      <X size={18} />
                    </button>
                  </div>
                  <nav aria-label="Dashboard navigation" className="mt-3 min-h-0 flex-1 overflow-y-auto px-2.5">
                    <SectionLabel collapsed={false} compact>Main</SectionLabel>
                    <MainLinks unread={unread} collapsed={false} compact onNavigate={close} pillId="nav-active-mobile" />
                    <div className="my-3.5 h-px bg-border/80" />
                    <SectionLabel collapsed={false} compact>Explore</SectionLabel>
                    <ExploreTree unread={unread} allowedCategories={allowedCategories} compact onNavigate={close} pillId="nav-active-mobile" />
                  </nav>
                  <div className="shrink-0 border-t border-border px-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5">
                    <ProfileCard user={user} collapsed={false} compact onNavigate={close} />
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}
