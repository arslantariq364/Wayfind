"use client";

import { Bell } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import { emitNotificationSync, onNotificationSync } from "@/lib/client-events";
import { createClient } from "@/lib/supabase/client";
import type { Category, Notification } from "@/lib/types";
import { cn, timeAgo } from "@/lib/utils";

export function NotificationBell({
  initialUnread,
  allowedCategories,
}: {
  initialUnread: number;
  allowedCategories: Category[];
}) {
  const router = useRouter();
  const popoverId = useId();
  const [open, setOpen] = useState(false);
  const [prevInitialUnread, setPrevInitialUnread] = useState(initialUnread);
  const [unread, setUnread] = useState(initialUnread);
  const [items, setItems] = useState<Notification[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [marking, setMarking] = useState(false);

  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  if (prevInitialUnread !== initialUnread) {
    setPrevInitialUnread(initialUnread);
    setUnread(initialUnread);
  }

  // Stay synchronized when notifications are marked read on the Notifications page.
  useEffect(() => {
    return onNotificationSync((detail) => {
      if (detail.kind === "mark-all") {
        setUnread(0);
        setItems((cur) => cur?.map((n) => ({ ...n, read_at: n.read_at ?? detail.readAt })) ?? null);
      } else if (detail.kind === "mark-ids") {
        setItems((cur) =>
          cur ? cur.map((n) => (detail.ids.includes(n.id) ? { ...n, read_at: n.read_at ?? detail.readAt } : n)) : null,
        );
        setUnread((u) => Math.max(0, u - detail.ids.length));
      } else if (detail.kind === "set-unread") {
        setUnread(Math.max(0, detail.unread));
      }
    });
  }, []);

  const close = useCallback((restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) {
      requestAnimationFrame(() => triggerRef.current?.focus({ preventScroll: true }));
    }
  }, []);

  const allowedKey = allowedCategories.join(",");

  const fetchNotifications = useCallback(async () => {
    setLoadError(null);
    try {
      const allowedSet = new Set(allowedKey.split(",").filter(Boolean));
      const { data, error } = await createClient()
        .from("notifications")
        .select("*, opportunity:opportunities(category)")
        .order("created_at", { ascending: false })
        .limit(40);
      if (error) {
        setLoadError("Could not load notifications.");
        setItems([]);
        return;
      }
      const filtered = ((data ?? []) as Array<Notification & { opportunity?: { category?: Category } | Array<{ category?: Category }> | null }>)
        .filter((n) => {
          const opp = Array.isArray(n.opportunity) ? n.opportunity[0] : n.opportunity;
          return !opp?.category || allowedSet.has(opp.category);
        })
        .slice(0, 8);
      setItems(filtered);
    } catch {
      setLoadError("Could not reach the server. Please try again.");
      setItems([]);
    }
  }, [allowedKey]);

  useEffect(() => {
    if (!open) return;

    const onMouseDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close(true);
      }
    };

    const raf = requestAnimationFrame(() => {
      popoverRef.current?.focus({ preventScroll: true });
    });

    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, close]);

  const markAll = async () => {
    if (marking) return;
    const prevUnread = unread;
    const prevItems = items;
    const now = new Date().toISOString();

    setMarking(true);
    setUnread(0);
    setItems((cur) => cur?.map((n) => ({ ...n, read_at: n.read_at ?? now })) ?? null);

    try {
      const { error } = await createClient()
        .from("notifications")
        .update({ read_at: now })
        .is("read_at", null);
      if (error) throw error;
      emitNotificationSync({ kind: "mark-all", readAt: now });
      router.refresh();
    } catch {
      setUnread(prevUnread);
      setItems(prevItems);
      toast.error("Could not mark notifications as read. Please try again.");
    } finally {
      setMarking(false);
    }
  };

  const markOne = async (n: Notification) => {
    if (n.read_at) return;
    const prevUnread = unread;
    const prevItems = items;
    const now = new Date().toISOString();

    setUnread((u) => Math.max(0, u - 1));
    setItems((cur) => cur?.map((item) => (item.id === n.id ? { ...item, read_at: now } : item)) ?? null);

    try {
      const { error } = await createClient()
        .from("notifications")
        .update({ read_at: now })
        .eq("id", n.id)
        .is("read_at", null);
      if (error) throw error;
      emitNotificationSync({ kind: "mark-ids", ids: [n.id], readAt: now });
      router.refresh();
    } catch {
      setUnread(prevUnread);
      setItems(prevItems);
      toast.error("Could not update notification status. Please try again.");
    }
  };

  return (
    <div ref={ref} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) void fetchNotifications();
        }}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={popoverId}
        aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}
        className="relative grid size-10 place-items-center rounded-xl bg-bg-subtle text-fg-muted ring-1 ring-border transition-colors hover:text-fg active:scale-95"
      >
        <Bell size={16} weight={unread ? "fill" : "regular"} aria-hidden="true" />
        {unread > 0 && (
          <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 flex size-3">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-accent opacity-50" />
            <span className="relative inline-flex size-3 rounded-full border-2 border-bg bg-accent" />
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            ref={popoverRef}
            id={popoverId}
            role="dialog"
            aria-label="Recent notifications"
            tabIndex={-1}
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 400, damping: 30 }}
            className="absolute right-0 z-40 mt-2 w-[min(360px,calc(100vw-1.5rem))] origin-top-right max-lg:fixed max-lg:right-3 max-lg:top-full rounded-2xl border border-border/80 bg-surface/95 shadow-xl backdrop-blur-xl outline-none ring-1 ring-border/50"
          >
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <p className="text-sm font-medium">
                Notifications {unread > 0 && <span className="font-mono text-xs text-accent-ink">({unread})</span>}
              </p>
              {unread > 0 && (
                <button
                  type="button"
                  disabled={marking}
                  onClick={markAll}
                  className="rounded-lg px-2 py-1 text-xs font-medium text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg disabled:opacity-50 max-lg:-mr-1 max-lg:min-h-10 max-lg:px-3"
                >
                  {marking ? "Marking…" : "Mark all read"}
                </button>
              )}
            </div>

            <div className="max-h-[min(24rem,60dvh)] overflow-y-auto p-1.5">
              {items === null ? (
                <div className="grid gap-2 p-2.5" role="status" aria-label="Loading notifications">
                  {[0, 1, 2].map((i) => (
                    <Skeleton key={i} className="h-10" />
                  ))}
                </div>
              ) : loadError ? (
                <div role="alert" className="px-3 py-6 text-center">
                  <p className="text-sm text-danger">{loadError}</p>
                  <button
                    type="button"
                    onClick={() => void fetchNotifications()}
                    className="mt-2 inline-flex h-8 items-center rounded-lg max-lg:h-10 border border-border px-3 text-xs font-medium text-fg hover:bg-surface-2"
                  >
                    Retry
                  </button>
                </div>
              ) : items.length === 0 ? (
                <p className="px-3 py-8 text-center text-sm text-fg-subtle">
                  Nothing yet. We will tell you when something matches.
                </p>
              ) : (
                <ul className="grid gap-0.5">
                  {items.map((n) => (
                    <li key={n.id}>
                      <Link
                        href="/dashboard/notifications"
                        onClick={() => {
                          void markOne(n);
                          close(false);
                        }}
                        className="flex min-h-11 items-start gap-3 rounded-xl px-2.5 py-2.5 transition-colors hover:bg-surface-2"
                      >
                        <span
                          aria-hidden="true"
                          className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", n.read_at ? "bg-transparent" : "bg-accent")}
                        />
                        <span className="min-w-0 flex-1">
                          <span className={cn("line-clamp-1 text-[13px] max-lg:line-clamp-2 max-lg:text-sm", n.read_at ? "text-fg-muted" : "font-medium text-fg")}>
                            {n.title}
                          </span>
                          {n.body && <span className="line-clamp-1 text-xs text-fg-subtle max-lg:line-clamp-2">{n.body}</span>}
                        </span>
                        <span className="shrink-0 font-mono text-[10px] text-fg-subtle max-lg:text-xs">{timeAgo(n.created_at)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <Link
              href="/dashboard/notifications"
              onClick={() => close(false)}
              className="block rounded-b-2xl border-t border-border px-4 py-2.5 text-center text-xs max-lg:py-3.5 max-lg:text-sm font-medium text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
            >
              View all notifications
            </Link>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
