"use client";

// Categories as a card carousel: one tall card in focus at the centre, the rest fanned out either side,
// smaller, dimmer and turned slightly away. Every few seconds the row advances by one (the next card
// glides in to the centre, the others shift along, and the far ones wrap round), so the whole range plays
// through by itself. Click any card to bring it forward; the cycle holds while the pointer is on the
// stage or the section is off-screen, and under reduced motion the row simply does not advance.
// The "top match" on each card is an illustrative sample.

import { ArrowUpRight } from "@phosphor-icons/react";
import { motion, useInView } from "motion/react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CategoryArt } from "@/components/category-art";
import { CategoryIcon } from "@/components/category-icon";
import { SignupStrip } from "@/components/landing/closing-cta";
import { Reveal } from "@/components/landing/reveal";
import { CONTAINER } from "@/components/landing/section-heading";
import { CATEGORY_META } from "@/lib/categories";
import type { Category } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useReducedMotionSafe } from "@/lib/use-reduced-motion-safe";

const ITEMS: { cat: Category; text: string; from: string }[] = [
  {
    cat: "internships",
    text: "Paid and unpaid internships, remote and on-site, with senior roles kept out of a student’s way.",
    from: "Remotive · Arbeitnow · company programmes",
  },
  {
    cat: "hackathons",
    text: "Online and in-person hackathons, from global sprints to your university’s GDG chapter.",
    from: "Devpost · MLH · Unstop · GDG",
  },
  {
    cat: "scholarships",
    text: "Fully and partially funded degrees, each with its real deadline and eligibility.",
    from: "HEC · Fulbright · Chevening · DAAD",
  },
  {
    cat: "research",
    text: "Summer research programmes, fellowships and lab roles in your field.",
    from: "Mitacs · Caltech SURF · CERN · OIST",
  },
  {
    cat: "courses",
    text: "Free courses picked to close the gaps between your skills and what listings ask for.",
    from: "Microsoft Learn · CS50 · freeCodeCamp · PIAIC",
  },
  {
    cat: "competitions",
    text: "Upcoming contest rounds and challenges, so you never find out the day after.",
    from: "Codeforces · ICPC · picoCTF · Kaggle",
  },
  {
    cat: "jobs",
    text: "Full-time, part-time and contract roles for graduates, ranked by how well your skills fit.",
    from: "Remotive · Arbeitnow · WeWorkRemotely",
  },
  {
    cat: "events",
    text: "DevFests, Build with AI days, workshops and meetups on campus and online.",
    from: "Google Developer Groups · universities",
  },
];

type Sample = [title: string, meta: string, score: number];
const SAMPLES: Record<Category, Sample[]> = {
  internships: [["Frontend Intern", "Remote · 3 months · Paid", 94], ["Data Analyst Intern", "Hybrid · Summer", 88], ["Product Design Intern", "Remote · Part-time", 81]],
  hackathons: [["AI Hackathon", "GDG Lahore · 5 days", 91], ["Global Sprint", "Online · 48 hours", 86], ["Local Hack Day", "In person · Saturday", 78]],
  scholarships: [["DAAD Scholarship", "Germany · Fully funded", 88], ["Chevening Award", "United Kingdom · Master’s", 84], ["HEC Need-based", "Pakistan · Undergraduate", 79]],
  research: [["ML Research Intern", "University AI lab", 96], ["CERN Summer Programme", "Geneva · Funded", 85], ["Caltech SURF", "Pasadena · 10 weeks", 80]],
  courses: [["CS50", "Harvard · Free", 79], ["Azure Fundamentals", "Microsoft Learn · Self-paced", 76], ["Responsive Web Design", "freeCodeCamp · Free", 72]],
  competitions: [["Codeforces Round", "Online · Saturday", 82], ["picoCTF", "Online · Security", 77], ["Kaggle Playground", "Online · Ongoing", 74]],
  jobs: [["Junior Developer", "Remote · Full-time", 86], ["Data Analyst", "Remote · Part-time", 74], ["QA Engineer", "Contract · 6 months", 70]],
  events: [["DevFest Lahore", "GDG · In person", 77], ["Build with AI Day", "Campus · Free", 73], ["Open-source Meetup", "Online · Thursday", 68]],
};

const CYCLE_MS = 1500;
const N = ITEMS.length;
// Per distance from the focused card: horizontal offset (px), scale, turn (deg) and opacity.
const SLOT: Record<number, { x: number; scale: number; rot: number; opacity: number }> = {
  0: { x: 0, scale: 1, rot: 0, opacity: 1 },
  1: { x: 308, scale: 0.88, rot: -14, opacity: 0.8 },
  2: { x: 566, scale: 0.77, rot: -22, opacity: 0.5 },
  3: { x: 790, scale: 0.68, rot: -28, opacity: 0.22 },
};

// On phones the neighbours sit closer so a sliver of each peeks in beside the focused card.
const SLOT_PHONE: typeof SLOT = {
  0: { x: 0, scale: 1, rot: 0, opacity: 1 },
  1: { x: 262, scale: 0.86, rot: 0, opacity: 0.55 },
  2: { x: 430, scale: 0.74, rot: 0, opacity: 0.25 },
  3: { x: 560, scale: 0.66, rot: 0, opacity: 0 },
};

function usePhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const on = () => setPhone(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return phone;
}

export function CategoriesSection({ counts, total }: { counts: Record<Category, number> | null; total: number | null }) {
  const [active, setActive] = useState(2);
  const reduced = useReducedMotionSafe();
  const phone = usePhone();
  const slots = phone ? SLOT_PHONE : SLOT;
  const wrapRef = useRef<HTMLDivElement>(null);
  const inView = useInView(wrapRef, { margin: "-15% 0px -15% 0px" });
  const [hold, setHold] = useState(false);
  const swipe = useRef<number | null>(null); // touch swipe start x
  const running = inView && !hold && !reduced;

  // It also never advances in the middle of a scroll: the cards hold until the page has been still a moment,
  // so the carousel's springs never compete with a scroll gesture for the main thread.
  useEffect(() => {
    if (!running) return;
    let lastScroll = 0;
    const onScroll = () => (lastScroll = performance.now());
    window.addEventListener("scroll", onScroll, { passive: true });
    let t = 0;
    const tick = () => {
      if (performance.now() - lastScroll < 350) {
        t = window.setTimeout(tick, 150);
        return;
      }
      setActive((c) => (c + 1) % N);
    };
    t = window.setTimeout(tick, CYCLE_MS);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("scroll", onScroll);
    };
  }, [running, active]);

  return (
    <section id="categories" aria-labelledby="categories-title" className="scroll-mt-16 overflow-hidden border-t border-border pb-16 pt-14 lg:pb-20 lg:pt-16">
      <div className={CONTAINER}>
        <Reveal className="mx-auto flex max-w-3xl flex-col items-center text-center">
          <h2 id="categories-title" className="text-balance text-[1.65rem] font-semibold leading-[1.08] tracking-[-0.03em] sm:text-[2.4rem] lg:text-[2.75rem]">
            Eight kinds of opportunity.{" "}
            <em className="font-serif text-[1.1em] font-normal italic leading-none tracking-[-0.02em] text-brand">One feed.</em>
          </h2>
          <p className="mt-3 max-w-md text-pretty text-[15.5px] leading-relaxed text-fg-muted">
            Follow the kinds you care about. Wayfind ranks everything inside them for you.
          </p>
        </Reveal>
      </div>

      <div ref={wrapRef} onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)} className="mt-9 lg:mt-11">
        {/* Stage */}
        <div
          className="relative mx-auto h-[420px] w-full max-w-[1720px] touch-pan-y [mask-image:linear-gradient(to_right,transparent,black_12%,black_88%,transparent)] [perspective:1500px]"
          role="group"
          onPointerDown={(e) => (swipe.current = e.pointerType === "mouse" ? null : e.clientX)}
          onPointerUp={(e) => {
            if (swipe.current === null) return;
            const dx = e.clientX - swipe.current;
            swipe.current = null;
            if (Math.abs(dx) > 40) setActive((c) => (c + (dx < 0 ? 1 : N - 1)) % N);
          }}
          onPointerCancel={() => (swipe.current = null)}
          aria-roledescription="carousel"
          aria-label="Kinds of opportunity"
        >
          {ITEMS.map(({ cat, text, from }, i) => {
            const o = ((i - active + N + N / 2) % N) - N / 2; // -4..3, the shortest way round
            const d = Math.abs(o);
            const slot = slots[Math.min(d, 3)];
            const sign = o < 0 ? -1 : 1;
            const hidden = d > 3;
            const on = o === 0;
            const top = SAMPLES[cat][0];
            return (
              <motion.div
                key={cat}
                role={on ? undefined : "button"}
                tabIndex={on ? -1 : 0}
                aria-label={on ? undefined : `Show ${CATEGORY_META[cat].label}`}
                onClick={() => setActive(i)}
                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setActive(i)}
                initial={false}
                animate={{ x: sign * slot.x, scale: slot.scale, rotateY: sign * slot.rot * -1, opacity: hidden ? 0 : slot.opacity }}
                transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 320, damping: 28, mass: 0.7 }}
                style={{ zIndex: 10 - d, pointerEvents: hidden ? "none" : "auto" }}
                className={cn(
                  "absolute left-1/2 top-3 -ml-[145px] flex h-[390px] w-[290px] flex-col overflow-hidden rounded-[28px] border bg-surface text-left",
                  on
                    ? "border-accent/40 shadow-[0_30px_60px_-28px_var(--accent)]"
                    : "cursor-pointer border-border shadow-[0_18px_36px_-28px_rgb(0_0_0/0.4)]",
                )}
              >
                {/* Illustration */}
                <div className="relative grid h-[148px] shrink-0 place-items-center overflow-hidden border-b border-border bg-[radial-gradient(70%_90%_at_50%_110%,color-mix(in_oklab,var(--accent)_20%,transparent),transparent_75%)]">
                  <div className="w-[120px] text-accent">
                    <CategoryArt category={cat} />
                  </div>
                  <span className="absolute left-4 top-4 grid size-9 place-items-center rounded-xl bg-surface/90 text-accent-ink ring-1 ring-border">
                    <CategoryIcon category={cat} className="size-[18px]" />
                  </span>
                  {counts && (
                    <span className="absolute right-4 top-4 rounded-full bg-accent-soft px-2.5 py-0.5 text-[12.5px] tabular-nums text-accent-ink">
                      <span className="font-semibold">{counts[cat].toLocaleString()}</span> open
                    </span>
                  )}
                </div>
                <div className="flex flex-1 flex-col p-5">
                  <h3 className="text-[26px] font-medium leading-none tracking-[-0.035em]">{CATEGORY_META[cat].label}</h3>
                  <p className="mt-2.5 text-pretty text-[14px] leading-relaxed text-fg-muted">{text}</p>
                  <p className="mt-2 truncate text-[12px] text-fg-subtle">From {from.split(" · ").slice(0, 3).join(" · ")}</p>
                  <div className="mt-auto flex items-center gap-2.5 rounded-xl border border-border bg-bg-subtle px-3 py-2">
                    <span className="min-w-0 flex-1 leading-tight">
                      <span className="block text-[10.5px] font-medium uppercase tracking-[0.12em] text-fg-subtle">Top match</span>
                      <span className="mt-0.5 block truncate text-[13px] font-semibold">{top[0]}</span>
                    </span>
                    <span className="rounded-md bg-accent px-2 py-0.5 text-[12px] font-semibold tabular-nums text-accent-fg">{top[2]}%</span>
                  </div>
                  <Link
                    href={`/dashboard/${cat}`}
                    tabIndex={on ? 0 : -1}
                    onClick={(e) => !on && e.preventDefault()}
                    className="group mt-3 inline-flex items-center gap-1 max-lg:-my-2 max-lg:py-2 text-[13.5px] font-semibold text-accent-ink hover:underline hover:underline-offset-4"
                  >
                    Browse {CATEGORY_META[cat].label.toLowerCase()}
                    <ArrowUpRight size={14} weight="bold" className="transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                  </Link>
                </div>
              </motion.div>
            );
          })}
        </div>

        {/* Progress dots */}
        <div className="mt-2 flex justify-center gap-2 max-lg:gap-0 max-lg:-mt-1" role="tablist" aria-label="Choose a kind">
          {ITEMS.map(({ cat }, i) => {
            const on = i === active;
            return (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={on}
                aria-label={CATEGORY_META[cat].label}
                onClick={() => setActive(i)}
                className="group grid h-6 place-items-center max-lg:h-11 max-lg:px-1.5"
              >
                <span className={cn("relative block h-1.5 overflow-hidden rounded-full transition-[width,background-color] duration-300", on ? "w-10 bg-border-strong" : "w-1.5 bg-border-strong group-hover:bg-fg-subtle")}>
                  {on && running && (
                    <motion.span
                      key={active}
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: CYCLE_MS / 1000, ease: "linear" }}
                      className="absolute inset-0 origin-left rounded-full bg-accent"
                    />
                  )}
                  {on && !running && <span className="absolute inset-0 rounded-full bg-accent" />}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <SignupStrip total={total} />
    </section>
  );
}
