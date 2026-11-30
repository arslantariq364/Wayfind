"use client";

import { ArrowRight, ArrowSquareOut, BellSimple, Checks, Sparkle } from "@phosphor-icons/react";
import { motion } from "motion/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { CategoryIcon } from "@/components/category-icon";
import { Button } from "@/components/ui/button";
import { ScoreRing } from "@/components/ui/score-ring";
import { CATEGORY_META } from "@/lib/categories";
import { emitNotificationSync, onNotificationSync } from "@/lib/client-events";
import { createClient } from "@/lib/supabase/client";
import type { Category, Notification } from "@/lib/types";
import { cn, timeAgo } from "@/lib/utils";

type Item = Notification & { url?: string | null; category?: Category | null };

/** Match notifications are titled "87% match: Title"; split that into a score and a title. */
function splitTitle(title: string): { score: number | null; text: string } {
  const m = title.match(/^(\d{1,3})% match:\s*(.+)$/);
  return m ? { score: Number(m[1]), text: m[2]! } : { score: null, text: title };
}

const DAY = 86_400_000;
/** Day buckets. `local` = the viewer's timezone (browser); the server render uses UTC. */
function groupOf(iso: string, now: number, local: boolean): string {
  const start = new Date(now);
  if (local) start.setHours(0, 0, 0, 0);
  else start.setUTCHours(0, 0, 0, 0);
  const t = +new Date(iso);
  if (t >= +start) return "Today";
  if (t >= +start - DAY) return "Yesterday";
  if (t >= +start - 6 * DAY) return "This week";
  return "Earlier";
}
const GROUPS = ["Today", "Yesterday", "This week", "Earlier"];
const noopSubscribe = () => () => {};

export function NotificationList({ initial }: { initial: Item[] }) {
  const router = useRouter();
  const [prevInitial, setPrevInitial] = useState(initial);
  const [items, setItems] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [tab, setTab] = useState<"all" | "unread">("all");
  // Fixed per mount so grouping is stable (and matches between server and client renders).
  const [now] = useState(() => Date.now());
  const inBrowser = useSyncExternalStore(noopSubscribe, () => true, () => false);

  if (prevInitial !== initial) {
    setPrevInitial(initial);
    setItems(initial);
  }

  // Stay synchronized when "Mark all read" or single-item read happens in the header bell.
  useEffect(() => {
    return onNotificationSync((detail) => {
      if (detail.kind === "mark-all") {
        setItems((cur) => cur.map((n) => ({ ...n, read_at: n.read_at ?? detail.readAt })));
      } else if (detail.kind === "mark-ids") {
        setItems((cur) =>
          cur.map((n) => (detail.ids.includes(n.id) ? { ...n, read_at: n.read_at ?? detail.readAt } : n)),
        );
      }
    });
  }, []);

  const unread = items.filter((i) => !i.read_at).length;

  const mark = async (ids: string[] | "all") => {
    const prev = items;
    const now = new Date().toISOString();
    const targetIds = ids === "all" ? items.filter((n) => !n.read_at).map((n) => n.id) : ids;
    if (targetIds.length === 0) return;

    setError(null);
    if (ids === "all") setMarkingAll(true);
    setItems((cur) =>
      cur.map((n) => (ids === "all" || targetIds.includes(n.id) ? { ...n, read_at: n.read_at ?? now } : n)),
    );

    try {
      const q = createClient().from("notifications").update({ read_at: now }).is("read_at", null);
      const { error: dbErr } = await (ids === "all" ? q : q.in("id", targetIds));
      if (dbErr) throw dbErr;

      if (ids === "all") {
        emitNotificationSync({ kind: "mark-all", readAt: now });
      } else {
        emitNotificationSync({ kind: "mark-ids", ids: targetIds, readAt: now });
      }
      router.refresh();
    } catch {
      // Revert optimistic update on failure
      setItems(prev);
      const msg = "Could not update notification status. Please try again.";
      setError(msg);
      toast.error(msg);
    } finally {
      if (ids === "all") setMarkingAll(false);
    }
  };

  const visible = tab === "unread" ? items.filter((n) => !n.read_at) : items;
  const groups = useMemo(() => {
    const map = new Map<string, Item[]>();
    for (const n of visible) {
      const g = groupOf(n.created_at, now, inBrowser);
      map.set(g, [...(map.get(g) ?? []), n]);
    }
    return GROUPS.filter((g) => map.has(g)).map((g) => ({ label: g, items: map.get(g)! }));
  }, [visible, now, inBrowser]);

  const thisWeek = items.filter((n) => now - +new Date(n.created_at) < 7 * DAY).length;
  const scores = items.map((n) => splitTitle(n.title).score).filter((x): x is number => x !== null);
  const best = scores.length ? Math.max(...scores) : null;
  const byCategory = useMemo(() => {
    const c = new Map<Category, number>();
    for (const n of items) if (n.category) c.set(n.category, (c.get(n.category) ?? 0) + 1);
    return [...c.entries()].sort((a, b) => b[1] - a[1]);
  }, [items]);

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
      {/* List */}
      <section className="min-w-0 overflow-hidden rounded-[22px] bg-surface shadow-[var(--shadow)] ring-1 ring-border">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
          <div role="tablist" aria-label="Filter notifications" className="relative flex rounded-xl bg-bg-subtle p-1 ring-1 ring-border">
            {(["all", "unread"] as const).map((t) => (
              <button
                key={t}
                role="tab"
                type="button"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={cn(
                  "relative h-8 rounded-lg px-3.5 text-sm font-medium transition-colors max-lg:h-9",
                  tab === t ? "text-fg" : "text-fg-muted hover:text-fg",
                )}
              >
                {tab === t && (
                  <motion.span
                    layoutId="notif-tab"
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-lg bg-surface shadow-2xs ring-1 ring-border"
                  />
                )}
                <span className="relative">
                  {t === "all" ? "All" : "Unread"}
                  <span className="ml-1.5 font-mono text-xs tabular-nums text-fg-subtle">{t === "all" ? items.length : unread}</span>
                </span>
              </button>
            ))}
          </div>
          <p aria-live="polite" className="sr-only">
            {unread ? `${unread} unread` : "All caught up"}
          </p>
          {unread > 0 && (
            <Button size="sm" variant="outline" className="max-lg:h-10" loading={markingAll} onClick={() => void mark("all")}>
              <Checks size={14} aria-hidden="true" /> Mark all read
            </Button>
          )}
        </div>

        {error && (
          <p role="alert" className="mx-4 mt-3 rounded-xl border border-danger/30 bg-danger/8 px-3.5 py-2.5 text-[13px] text-danger sm:mx-5">
            {error}
          </p>
        )}

        {groups.length === 0 ? (
          <div className="flex flex-col items-center px-6 py-16 text-center">
            <span className="grid size-12 place-items-center rounded-2xl bg-accent-soft text-accent-ink">
              <Checks size={22} />
            </span>
            <p className="mt-3 text-sm font-semibold">You&apos;re all caught up</p>
            <p className="mt-1 text-sm text-fg-muted">No unread notifications.</p>
          </div>
        ) : (
          groups.map((g) => (
            <div key={g.label}>
              <h2 className="sticky top-0 z-[1] bg-surface/95 px-4 pb-2 pt-4 text-[11px] font-semibold uppercase tracking-[0.14em] text-fg-subtle backdrop-blur sm:px-5">
                {g.label}
              </h2>
              <ul className="divide-y divide-border/70">
                {g.items.map((n, i) => {
                  const { score, text } = splitTitle(n.title);
                  const unreadRow = !n.read_at;
                  const content = (
                    <>
                      <span className="relative shrink-0">
                        {score !== null ? (
                          <ScoreRing score={score} size={44} />
                        ) : (
                          <span className="grid size-11 place-items-center rounded-full bg-bg-subtle text-fg-muted ring-1 ring-border">
                            <BellSimple size={18} />
                          </span>
                        )}
                        {unreadRow && (
                          <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 size-3 rounded-full bg-accent ring-2 ring-surface" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1 text-left">
                        {n.category && (
                          <span className="mb-1 inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-fg-subtle">
                            <CategoryIcon category={n.category} className="size-3.5" />
                            {CATEGORY_META[n.category]?.short ?? n.category}
                          </span>
                        )}
                        <span className={cn("block break-words text-[15px] leading-snug", unreadRow ? "font-semibold text-fg" : "text-fg-muted")}>
                          {unreadRow && <span className="sr-only">Unread: </span>}
                          {text}
                        </span>
                        {n.body && (
                          <span className="mt-1 line-clamp-2 block break-words text-[13px] leading-relaxed text-fg-subtle">{n.body}</span>
                        )}
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-2 pt-0.5">
                        <span className="font-mono text-[11px] text-fg-subtle max-lg:text-xs">{timeAgo(n.created_at)}</span>
                        {n.url && (
                          <span className="grid size-7 place-items-center rounded-lg text-fg-subtle ring-1 ring-border transition-colors group-hover:bg-accent group-hover:text-accent-fg group-hover:ring-accent">
                            <ArrowSquareOut size={13} aria-hidden="true" />
                          </span>
                        )}
                      </span>
                    </>
                  );
                  const rowCls = cn(
                    "group flex w-full items-start gap-3.5 px-4 py-4 text-left transition-colors hover:bg-surface-2 sm:gap-4 sm:px-5",
                    unreadRow && "bg-accent-soft/20",
                  );
                  return (
                    <motion.li
                      key={n.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ type: "spring", stiffness: 160, damping: 22, delay: Math.min(i, 15) * 0.025 }}
                    >
                      {n.url ? (
                        <a
                          href={n.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => unreadRow && void mark([n.id])}
                          className={rowCls}
                        >
                          {content}
                        </a>
                      ) : (
                        <button type="button" onClick={() => unreadRow && void mark([n.id])} className={rowCls}>
                          {content}
                        </button>
                      )}
                    </motion.li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
      </section>

      {/* Summary rail */}
      <aside className="grid gap-5 sm:grid-cols-2 xl:sticky xl:top-[92px] xl:grid-cols-1">
        <div className="rounded-[22px] bg-surface p-5 shadow-[var(--shadow)] ring-1 ring-border">
          <p className="text-sm font-semibold tracking-tight">Overview</p>
          <dl className="mt-4 grid grid-cols-3 gap-2">
            {[
              { k: "Unread", v: unread },
              { k: "This week", v: thisWeek },
              { k: "Best match", v: best !== null ? `${best}%` : "–" },
            ].map((s) => (
              <div key={s.k} className="rounded-2xl bg-bg-subtle px-3 py-3 ring-1 ring-border">
                <dd className="font-mono text-xl font-semibold tabular-nums tracking-tight">{s.v}</dd>
                <dt className="mt-0.5 text-[11px] text-fg-muted">{s.k}</dt>
              </div>
            ))}
          </dl>
          {byCategory.length > 0 && (
            <ul className="mt-5 grid gap-2.5">
              {byCategory.slice(0, 5).map(([cat, count]) => (
                <li key={cat}>
                  <Link href={`/dashboard/${cat}`} className="group flex items-center gap-3 text-sm">
                    <span className="grid size-8 place-items-center rounded-xl bg-accent-soft text-accent-ink">
                      <CategoryIcon category={cat} className="size-4" />
                    </span>
                    <span className="flex-1 text-fg-muted transition-colors group-hover:text-fg">{CATEGORY_META[cat]?.label ?? cat}</span>
                    <span className="font-mono text-xs tabular-nums text-fg-subtle">{count}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="relative overflow-hidden rounded-[22px] bg-surface p-5 shadow-[var(--shadow)] ring-1 ring-border">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{ background: "radial-gradient(80% 90% at 100% 0%, color-mix(in oklab, var(--accent) 14%, transparent), transparent 70%)" }}
          />
          <p className="relative flex items-center gap-2 text-sm font-semibold tracking-tight">
            <Sparkle size={15} weight="fill" className="text-accent" /> Want sharper alerts?
          </p>
          <p className="relative mt-1.5 text-[13px] leading-relaxed text-fg-muted">
            You&apos;re alerted when a new listing scores 70+ for you. More skills and clear goals on your profile mean more accurate matches.
          </p>
          <Link
            href="/dashboard/profile"
            className="relative mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-accent-ink hover:underline"
          >
            Improve your profile <ArrowRight size={14} weight="bold" />
          </Link>
        </div>
      </aside>
    </div>
  );
}
