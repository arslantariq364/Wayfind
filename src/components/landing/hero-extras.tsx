"use client";

// Hero furniture that gives the first screen its bottom edge and fills tall windows with something
// purposeful (all of it echoes the product's eight categories):
//  - CategoryStrip: a slim marquee along the bottom of the screen: the categories with their live
//    open counts, each a link into that feed.
//  - FloatingIcons: a few category icons drifting gently in the background. Tall windows only, where
//    the empty space is; transform-only motion.
//  - Rings: faint concentric rings behind the console, giving the right half some depth.

import Link from "next/link";
import { CategoryIcon } from "@/components/category-icon";
import { CONTAINER } from "@/components/landing/section-heading";
import { useHeroFrozen } from "@/components/landing/hero-stage";
import { InfiniteSlider } from "@/components/ui/infinite-slider";
import { CATEGORY_META } from "@/lib/categories";
import { CATEGORIES, type Category } from "@/lib/types";

export function CategoryStrip({ counts }: { counts: Record<Category, number> | null }) {
  const frozen = useHeroFrozen();
  return (
    <div className="relative shrink-0 border-t border-border/70 bg-bg/55">
      <div className={`${CONTAINER} flex items-center gap-6 py-3.5`}>
        <p className="hidden shrink-0 items-center gap-2 text-[12.5px] font-medium text-fg-muted lg:flex">
          <span className="relative flex size-1.5" aria-hidden="true">
            <span className="absolute inset-0 rounded-full bg-accent opacity-60 [animation:wf-ping-ring_2.4s_ease-out_infinite]" />
            <span className="relative size-1.5 rounded-full bg-accent" />
          </span>
          One feed for all of it
        </p>
        <div className="min-w-0 flex-1 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_6%,black_94%,transparent)]">
          <InfiniteSlider gap={10} speed={34} speedOnHover={12} paused={frozen}>
            {CATEGORIES.map((c) => (
              <Link
                key={c}
                href={`/dashboard/${c}`}
                className="group inline-flex shrink-0 items-center gap-2 rounded-full border border-border bg-surface px-3.5 py-1.5 text-[13px] font-medium text-fg-muted max-lg:py-2.5 max-lg:text-[14px] transition-[border-color,color,background-color] duration-200 hover:border-accent/40 hover:bg-accent-soft hover:text-accent-ink"
              >
                <CategoryIcon category={c} className="size-[15px] text-accent-ink dark:text-accent" />
                {CATEGORY_META[c].label}
                {counts && (
                  <span className="tabular-nums text-fg-subtle transition-colors group-hover:text-accent-ink">
                    {counts[c].toLocaleString()}
                  </span>
                )}
              </Link>
            ))}
          </InfiniteSlider>
        </div>
      </div>
    </div>
  );
}

const TILES: { cat: Category; pos: string; size: number; r: number; dur: number; delay: number }[] = [
  { cat: "hackathons", pos: "left-[3%] top-[9%]", size: 56, r: -8, dur: 7.5, delay: 0 },
  { cat: "scholarships", pos: "left-[44%] top-[6%]", size: 46, r: 7, dur: 8.5, delay: -2 },
  { cat: "research", pos: "right-[3%] top-[10%]", size: 58, r: 8, dur: 9, delay: -4 },
  { cat: "jobs", pos: "left-[3%] bottom-[19%]", size: 48, r: 6, dur: 8, delay: -1 },
  { cat: "competitions", pos: "left-[44%] bottom-[16%]", size: 52, r: -7, dur: 9.5, delay: -5 },
  { cat: "events", pos: "right-[3%] bottom-[21%]", size: 46, r: -5, dur: 7, delay: -3 },
];

export function FloatingIcons() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 -z-10 hidden [@media(min-height:820px)_and_(min-width:1180px)]:block"
    >
      {TILES.map((t) => (
        <span
          key={t.cat}
          className={`absolute grid place-items-center rounded-2xl border border-border bg-surface/85 text-accent-ink shadow-[0_16px_32px_-18px_oklch(0.3_0.05_155/0.4)] dark:text-accent ${t.pos}`}
          style={{
            width: t.size,
            height: t.size,
            rotate: `${t.r}deg`,
            animation: `wf-float ${t.dur}s ease-in-out ${t.delay}s infinite`,
          }}
        >
          <CategoryIcon category={t.cat} className="size-[44%]" />
        </span>
      ))}
    </div>
  );
}

export function Rings() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute -right-[12%] top-1/2 -z-10 hidden aspect-square w-[62%] -translate-y-[54%] lg:block [mask-image:radial-gradient(closest-side,black_55%,transparent)]"
    >
      {[0.38, 0.62, 0.86, 1].map((k) => (
        <span
          key={k}
          className="absolute left-1/2 top-1/2 rounded-full border border-border"
          style={{ width: `${k * 100}%`, height: `${k * 100}%`, transform: "translate(-50%, -50%)" }}
        />
      ))}
    </div>
  );
}
