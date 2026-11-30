"use client";

import { Bell, MapPin } from "@phosphor-icons/react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { memo, useEffect, useState } from "react";
import { CategoryIcon } from "@/components/category-icon";
import type { Category } from "@/lib/types";

type Item = { id: string; title: string; org: string; cat: Category; where: string; score: number };
/** A real open listing passed in by the landing page (scores are added here, as examples). */
export type PreviewItem = Omit<Item, "score">;

/** Example scores for the preview: visitors have no resume yet, so these are illustrative. */
const EXAMPLE_SCORES = [91, 84, 78, 72, 69];

/** Shown only when the database is unavailable; labelled as examples. */
const SAMPLE: Item[] = [
  { id: "a", title: "ML Research Intern, Speech", org: "Halden Labs", cat: "internships", where: "Remote", score: 91 },
  { id: "b", title: "Climate Data Hackathon", org: "Devpost", cat: "hackathons", where: "Online · $12k", score: 84 },
  { id: "c", title: "Mitacs Globalink Research", org: "Mitacs", cat: "research", where: "Canada", score: 78 },
  { id: "d", title: "Codeforces Round (Div. 2)", org: "Codeforces", cat: "competitions", where: "Online", score: 72 },
  { id: "e", title: "DAAD Postgraduate Scholarship", org: "DAAD", cat: "scholarships", where: "Germany", score: 69 },
];

function jitter(items: Item[]): Item[] {
  return items
    .map((i) => ({ ...i, score: Math.max(58, Math.min(97, i.score + Math.round((Math.random() - 0.5) * 18))) }))
    .sort((a, b) => b.score - a.score);
}

export const FeedPreview = memo(function FeedPreview({ listings }: { listings?: PreviewItem[] | null }) {
  const real = Boolean(listings?.length);
  const [items, setItems] = useState<Item[]>(() =>
    real ? listings!.slice(0, 5).map((l, i) => ({ ...l, score: EXAMPLE_SCORES[i] ?? 65 })) : SAMPLE,
  );
  const toastItem = items.find((i) => i.cat === "internships" || i.cat === "hackathons") ?? items[0];
  const [toast, setToast] = useState(false);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (reduced) return;
    const t = setInterval(() => setItems((cur) => jitter(cur)), 2800);
    const n = setInterval(() => {
      setToast(true);
      setTimeout(() => setToast(false), 3000);
    }, 7000);
    const first = setTimeout(() => {
      setToast(true);
      setTimeout(() => setToast(false), 3000);
    }, 1400);
    return () => {
      clearInterval(t);
      clearInterval(n);
      clearTimeout(first);
    };
  }, [reduced]);

  return (
    <div className="relative">
      <div className="rounded-[2rem] border border-border bg-surface/80 p-2 shadow-soft backdrop-blur">
        <div className="rounded-[1.6rem] border border-border bg-bg p-3.5 sm:p-5">
          <div className="mb-3.5 flex items-center justify-between gap-3 sm:mb-4">
            <div>
              <p className="text-[13px] font-medium">For you</p>
              <p className="text-xs text-fg-subtle">
                {real ? "Open listings right now · example match scores" : "Example listings and scores"}
              </p>
            </div>
            {real ? (
              <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-accent-soft px-2.5 py-1 text-[11px] font-medium text-accent-ink">
                <span className="relative flex size-1.5">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-accent opacity-60" />
                  <span className="relative inline-flex size-1.5 rounded-full bg-accent" />
                </span>
                Live
              </span>
            ) : (
              <span className="shrink-0 rounded-full border border-border px-2.5 py-1 text-[11px] font-medium text-fg-muted">Example</span>
            )}
          </div>
          <ul className="grid grid-cols-1 gap-2">
            {items.map((i) => (
              <motion.li
                layout
                key={i.id}
                transition={{ type: "spring", stiffness: 100, damping: 20 }}
                className="flex min-w-0 items-center gap-2.5 rounded-2xl border border-border bg-surface px-2.5 py-2.5 sm:gap-3 sm:px-3"
              >
                <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-surface-2 text-fg-muted sm:size-9">
                  <CategoryIcon category={i.cat} className="size-[18px]" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium">{i.title}</p>
                  <p className="flex min-w-0 items-center gap-1 text-[11.5px] text-fg-subtle">
                    <span className="shrink-0">{i.org}</span>
                    <span aria-hidden className="shrink-0">·</span>
                    <MapPin size={11} className="shrink-0" />
                    <span className="truncate">{i.where}</span>
                  </p>
                </div>
                <motion.span
                  key={i.score}
                  initial={{ opacity: 0.4, y: -3 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="shrink-0 font-mono text-xs font-semibold tabular-nums text-accent-ink"
                >
                  {i.score}%
                </motion.span>
              </motion.li>
            ))}
          </ul>
        </div>
      </div>

      {/* Phones: centred under the card and fully on screen. sm+: tucked off the bottom-left corner. */}
      <div className="pointer-events-none absolute inset-x-3 -bottom-8 flex justify-center sm:inset-x-auto sm:-bottom-6 sm:-left-10 sm:justify-start">
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 380, damping: 18 }}
            className="pointer-events-auto flex w-full max-w-[300px] items-center gap-3 rounded-2xl border border-border bg-surface p-3 shadow-soft sm:w-auto sm:max-w-[260px]"
          >
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-fg text-bg">
              <Bell size={14} weight="fill" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-medium">{real ? "New listing for you" : "New match"}</p>
              <p className="truncate text-[11px] text-fg-subtle">
                {toastItem ? `${toastItem.title}${toastItem.org ? ` · ${toastItem.org}` : ""}` : ""}
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      </div>
    </div>
  );
});
