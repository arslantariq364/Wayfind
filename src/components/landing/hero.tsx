"use client";

// Hero: a split first screen, exactly one window tall (below the nav), so the page can pin it and
// raise the next layer over it.
//  - Left, vertically centred: the promise, the supporting line, the sign-up actions (one primary
//    button, then Google and GitHub below it) and a couple of honest trust points.
//  - Right: a working match console. Toggling skills re-scores and re-orders the feed with layout
//    motion, so the first screen shows the mechanism instead of describing it. Untouched, it
//    cycles through a few sample profiles, and a small "new match" alert pops in now and then.

import NumberFlow from "@number-flow/react";
import { ArrowRight, BellRinging, Check, FileText, MapPin, Sparkle } from "@phosphor-icons/react";
import { AnimatePresence, animate, LayoutGroup, motion, useInView, useMotionValue, useMotionValueEvent } from "motion/react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { GitHubBrandIcon, GoogleBrandIcon } from "@/components/auth/oauth-buttons";
import { CategoryIcon } from "@/components/category-icon";
import type { PreviewItem } from "@/components/landing/feed-preview";
import { CategoryStrip, FloatingIcons, Rings } from "@/components/landing/hero-extras";
import { useHeroFrozen } from "@/components/landing/hero-stage";
import { CONTAINER } from "@/components/landing/section-heading";
import { friendlyAuthError } from "@/lib/auth-errors";
import { createClient } from "@/lib/supabase/client";
import type { Category } from "@/lib/types";
import { useReducedMotionSafe } from "@/lib/use-reduced-motion-safe";
import { cn } from "@/lib/utils";

const EASE = [0.16, 1, 0.3, 1] as const;

const SKILLS = ["Python", "Machine learning", "React", "UI design", "Data analysis", "Public speaking"] as const;
type Skill = (typeof SKILLS)[number];

type SampleOpp = {
  id: string;
  title: string;
  org: string;
  cat: Category;
  where: string;
  closes: string;
  /** Baseline fit before skills are considered; distinct per listing so scores never tie. */
  base: number;
  wants: Skill[];
};

// Illustrative listings (labelled as such in the console). Kinds and organisers mirror real sources.
const SAMPLE: SampleOpp[] = [
  { id: "ml", title: "Machine Learning Research Intern", org: "University AI lab", cat: "research", where: "Remote", closes: "12d", base: 51, wants: ["Python", "Machine learning"] },
  { id: "gdg", title: "Build with AI Hackathon", org: "GDG Lahore", cat: "hackathons", where: "Lahore", closes: "5d", base: 48, wants: ["Python", "Machine learning", "React"] },
  { id: "fe", title: "Frontend Developer Intern", org: "Remote startup", cat: "internships", where: "Remote", closes: "9d", base: 45, wants: ["React", "UI design"] },
  { id: "daad", title: "Fully funded Master’s scholarship", org: "DAAD", cat: "scholarships", where: "Germany", closes: "31d", base: 42, wants: ["Data analysis", "Public speaking"] },
  { id: "ux", title: "Product Design Challenge", org: "Unstop", cat: "competitions", where: "Online", closes: "7d", base: 39, wants: ["UI design", "Public speaking"] },
  { id: "cf", title: "Codeforces Round (Div. 3)", org: "Codeforces", cat: "competitions", where: "Online", closes: "3d", base: 36, wants: ["Python", "Data analysis"] },
];

const PRESETS: Skill[][] = [
  ["Python", "Machine learning"],
  ["React", "UI design"],
  ["Data analysis", "Public speaking"],
];

function scoreFor(o: SampleOpp, skills: Set<Skill>) {
  const hit = o.wants.filter((w) => skills.has(w)).length;
  return Math.min(98, Math.round(o.base + (46 * hit) / o.wants.length - (hit === 0 ? 4 : 0)));
}

export function Hero({
  total,
  counts,
}: {
  total: number | null;
  counts?: Record<Category, number> | null;
  preview?: PreviewItem[] | null;
}) {
  const reduced = useReducedMotionSafe();
  const [oauthLoading, setOauthLoading] = useState<"google" | "github" | null>(null);

  const continueWith = async (provider: "google" | "github") => {
    setOauthLoading(provider);
    let redirected = false;
    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider,
        options: { redirectTo: `${window.location.origin}/auth/callback?next=/dashboard` },
      });
      if (error) {
        toast.error(friendlyAuthError(error, "oauth"));
        return;
      }
      if (data?.url) redirected = true;
    } catch (err) {
      toast.error(friendlyAuthError(err, "oauth"));
    } finally {
      if (!redirected) setOauthLoading(null);
    }
  };

  const rise = (delay: number) =>
    reduced
      ? {}
      : {
          initial: { opacity: 0, y: 22, filter: "blur(6px)" },
          animate: { opacity: 1, y: 0, filter: "blur(0px)" },
          transition: { duration: 0.8, ease: EASE, delay },
        };

  return (
    // min-h-dvh with a nav-height bottom pad: the visible area below the nav is the centring box.
    <section
      aria-labelledby="hero-title"
      className="relative isolate flex min-h-dvh flex-col overflow-hidden pb-16"
    >
      {/* Ground: a soft field of the accent behind the console, and a faint grid that fades out. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(55%_60%_at_82%_42%,color-mix(in_oklab,var(--accent)_13%,transparent),transparent_70%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(to_right,var(--border)_1px,transparent_1px),linear-gradient(to_bottom,var(--border)_1px,transparent_1px)] bg-[size:72px_72px] opacity-45 [mask-image:radial-gradient(75%_70%_at_50%_45%,#000_15%,transparent_100%)] dark:opacity-25"
      />

      <Rings />
      <FloatingIcons />

      {/* The centring box: everything between the nav and the category strip */}
      <div className="flex flex-1 items-center">
      <div className={cn(CONTAINER, "w-full py-8 sm:py-10 lg:py-12")}>
        <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-8 xl:gap-14">
          {/* LEFT: the promise and the actions */}
          <div className="flex min-w-0 flex-col items-center justify-center lg:col-span-6">
            {/* One column edge: this wrapper is as wide as the headline's longest line (the paragraph is
                told not to count toward that), and the paragraph and the action block fill it exactly. */}
            <div className="flex w-fit max-w-full flex-col items-center text-center">
            <h1
              id="hero-title"
              className="text-balance text-[2.05rem] font-medium min-[400px]:text-[2.35rem] leading-[1.05] tracking-[-0.04em] sm:text-[3.1rem] lg:text-[3.4rem] xl:text-[3.9rem] 2xl:text-[4.4rem] 3xl:text-[4.75rem]"
            >
              <Word i={0} reduced={reduced} className="text-brand-light">
                Every
              </Word>{" "}
              <Word i={1} reduced={reduced}>
                opportunity,
              </Word>
              <br />
              <Word
                i={2}
                reduced={reduced}
                className="font-serif text-[1.1em] font-normal italic leading-none tracking-[-0.02em] text-brand"
              >
                ranked for you.
              </Word>
            </h1>

            <motion.p
              {...rise(0.1)}
              className="mt-5 w-full text-balance text-[15px] leading-relaxed sm:mt-6 sm:text-[16px] text-fg-muted [contain:inline-size] sm:text-[17px]"
            >
              Upload your resume once. Wayfind ranks internships, hackathons, scholarships, research and contests
              against your skills, and alerts you before deadlines close.
            </motion.p>

            <motion.div {...rise(0.2)} className="mt-8 w-full max-w-[36rem]">
              <Link
                href="/signup"
                className="group flex h-[3.25rem] w-full items-center justify-center gap-2.5 rounded-full bg-fg text-[16px] font-semibold text-bg shadow-[0_14px_32px_-14px_oklch(0.3_0.05_155/0.55)] transition-[transform,opacity] duration-200 hover:opacity-90 active:scale-[0.98] sm:h-14 sm:text-[17px]"
              >
                Get started free
                <ArrowRight size={18} weight="bold" className="transition-transform duration-200 group-hover:translate-x-0.5" />
              </Link>

              <div className="my-5 flex items-center gap-4 text-[13px] text-fg-subtle max-sm:hidden" aria-hidden="true">
                <span className="h-px flex-1 bg-border" />
                or continue with
                <span className="h-px flex-1 bg-border" />
              </div>

              <div className="grid grid-cols-2 gap-3 max-sm:hidden">
                <OAuthButton provider="google" loading={oauthLoading} onClick={continueWith} />
                <OAuthButton provider="github" loading={oauthLoading} onClick={continueWith} />
              </div>
            </motion.div>

            <motion.ul {...rise(0.3)} className="mt-8 max-sm:mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[14px] text-fg-muted">
              <li className="flex items-center gap-2">
                <span className="relative flex size-2" aria-hidden="true">
                  <span className="absolute inset-0 rounded-full bg-accent opacity-60 [animation:wf-ping-ring_2.2s_ease-out_infinite]" />
                  <span className="relative size-2 rounded-full bg-accent" />
                </span>
                {total ? (
                  <span>
                    <span className="font-semibold tabular-nums text-fg">
                      <NumberFlow value={total} />
                    </span>{" "}
                    open right now
                  </span>
                ) : (
                  <span>Synced every morning</span>
                )}
              </li>
              <li className="flex items-center gap-1.5">
                <Check size={16} weight="bold" className="text-accent-ink dark:text-accent" aria-hidden="true" />
                Free for students
              </li>
              <li className="flex items-center gap-1.5">
                <Check size={16} weight="bold" className="text-accent-ink dark:text-accent" aria-hidden="true" />
                Resume never stored
              </li>
            </motion.ul>
            </div>
          </div>

          {/* RIGHT: the working console */}
          <motion.div
            {...(reduced
              ? {}
              : {
                  initial: { opacity: 0, y: 30, x: 16 },
                  animate: { opacity: 1, y: 0, x: 0 },
                  transition: { duration: 1, ease: EASE, delay: 0.2 },
                })}
            className="relative min-w-0 lg:col-span-6"
          >
            <MatchConsole />
          </motion.div>
        </div>
      </div>
      </div>

      <CategoryStrip counts={counts ?? null} />
    </section>
  );
}

/** One headline chunk that rises into place; the chunks stagger so the line reads as it arrives. */
function Word({
  i,
  reduced,
  className,
  children,
}: {
  i: number;
  reduced: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  if (reduced) return <span className={cn("inline-block", className)}>{children}</span>;
  return (
    <motion.span
      className={cn("inline-block", className)}
      initial={{ opacity: 0, y: "0.4em", filter: "blur(6px)" }}
      animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      transition={{ duration: 0.7, ease: EASE, delay: 0.05 + i * 0.12 }}
    >
      {children}
    </motion.span>
  );
}

function OAuthButton({
  provider,
  loading,
  onClick,
}: {
  provider: "google" | "github";
  loading: "google" | "github" | null;
  onClick: (p: "google" | "github") => void;
}) {
  const label = provider === "google" ? "Google" : "GitHub";
  return (
    <button
      type="button"
      disabled={loading !== null}
      onClick={() => onClick(provider)}
      aria-label={`Continue with ${label}`}
      className="inline-flex h-12 items-center justify-center gap-2.5 rounded-full border border-border-strong bg-surface text-[15px] font-medium text-fg transition-[background-color,border-color,transform] duration-200 hover:border-fg/25 hover:bg-surface-2 active:scale-[0.98] disabled:opacity-60"
    >
      {loading === provider ? (
        <span className="size-4 animate-spin rounded-full border-2 border-fg border-r-transparent" />
      ) : provider === "google" ? (
        <GoogleBrandIcon className="size-5" />
      ) : (
        <GitHubBrandIcon className="size-5" />
      )}
      <span>{label}</span>
    </button>
  );
}

// ---------------------------------------------------------------------------
// Match console
// ---------------------------------------------------------------------------

function MatchConsole() {
  const reduced = useReducedMotionSafe();
  const frozen = useHeroFrozen();
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: "-10% 0px" });
  const [skills, setSkills] = useState<Set<Skill>>(() => new Set(PRESETS[0]));
  const [touched, setTouched] = useState(false);
  const [alert, setAlert] = useState(false);

  // Idle demo: cycle sample profiles until the visitor takes over.
  useEffect(() => {
    if (reduced || touched || !inView || frozen) return;
    let i = 0;
    const id = window.setInterval(() => {
      i = (i + 1) % PRESETS.length;
      setSkills(new Set(PRESETS[i]));
    }, 3600);
    return () => window.clearInterval(id);
  }, [reduced, touched, inView, frozen]);

  // A "new match" alert pops in now and then: it is what the product does after the first ranking.
  useEffect(() => {
    if (reduced || !inView || frozen) return;
    const timers: number[] = [];
    const flash = () => {
      setAlert(true);
      timers.push(window.setTimeout(() => setAlert(false), 3400));
    };
    timers.push(window.setTimeout(flash, 2400));
    const loop = window.setInterval(flash, 9000);
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      window.clearInterval(loop);
    };
  }, [reduced, inView, frozen]);

  const ranked = useMemo(
    () =>
      SAMPLE.map((o) => ({ ...o, score: scoreFor(o, skills) })).sort(
        (a, b) => b.score - a.score || parseInt(a.closes) - parseInt(b.closes),
      ),
    [skills],
  );

  const toggle = (s: Skill) => {
    setTouched(true);
    setSkills((prev) => {
      const next = new Set(prev);
      if (next.has(s)) next.delete(s);
      else next.add(s);
      return next;
    });
  };

  return (
    <div ref={ref} className="relative">
      <div className="overflow-hidden rounded-[22px] border border-border bg-surface shadow-[0_1px_2px_oklch(0.2_0.02_155/0.05),0_40px_80px_-40px_oklch(0.2_0.04_155/0.35)] dark:shadow-[0_40px_80px_-40px_rgb(0_0_0/0.7)]">
        {/* Title bar */}
        <div className="flex h-12 items-center justify-between gap-3 border-b border-border px-4 sm:px-5">
          <div className="flex items-center gap-2.5 text-[13px] font-medium">
            <Sparkle size={15} weight="fill" className="text-accent" aria-hidden="true" />
            <span>Your feed</span>
            <span className="hidden text-fg-subtle sm:inline">· sorted by match</span>
          </div>
          <span className="rounded-full border border-border px-2.5 py-0.5 text-[11px] font-medium text-fg-subtle max-lg:text-[12px]">
            Illustrative sample
          </span>
        </div>

        {/* Profile: the resume, and the skills it found (tap to change) */}
        <div className="border-b border-border bg-bg-subtle/60 px-4 py-3.5 sm:px-5 [@media(min-height:860px)]:py-4">
          <div className="flex items-center gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent-ink">
              <FileText size={17} weight="duotone" />
            </span>
            <div className="min-w-0 leading-tight">
              <p className="truncate text-[13px] font-semibold">resume.pdf</p>
              <p className="truncate text-[11.5px] text-fg-subtle max-lg:text-[12.5px]">Read in memory, never stored</p>
            </div>
            <span className="ml-auto flex shrink-0 items-center gap-1 text-[11.5px] font-medium text-fg-subtle max-lg:text-[12.5px]">
              <Check size={13} weight="bold" className="text-accent" aria-hidden="true" />
              Skills found
            </span>
          </div>
          <div
            role="group"
            aria-label="Your skills. Tap to change"
            className="mt-3 flex flex-wrap gap-1.5 max-lg:gap-2"
          >
            {SKILLS.map((s) => {
              const on = skills.has(s);
              return (
                <button
                  key={s}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(s)}
                  className={cn(
                    "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-medium max-lg:h-9 max-lg:px-3 max-lg:text-[13px] transition-[background-color,border-color,color] duration-200",
                    on
                      ? "border-accent/40 bg-accent-soft text-accent-ink"
                      : "border-border bg-surface text-fg-muted hover:border-border-strong hover:text-fg",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn("size-1.5 rounded-full transition-colors", on ? "bg-accent" : "bg-border-strong")}
                  />
                  {s}
                </button>
              );
            })}
          </div>
        </div>

        {/* Ranked list */}
        <LayoutGroup>
          <ol className="p-2 sm:p-2.5" aria-label="Opportunities ranked for this profile" aria-live="polite">
            {ranked.map((o, i) => (
              <motion.li
                key={o.id}
                layout={reduced ? false : "position"}
                transition={{ type: "spring", stiffness: 420, damping: 38, mass: 0.9 }}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-2.5 py-2 sm:gap-3.5 [@media(min-height:860px)]:py-2.5",
                  i === 0 ? "bg-accent-soft" : "bg-surface",
                  i === 5 && "hidden [@media(min-height:880px)]:flex",
                  i === 4 && "max-sm:hidden [@media(max-height:760px)]:hidden",
                )}
              >
                <span className="w-3.5 shrink-0 text-center text-[12px] font-medium tabular-nums text-fg-subtle">{i + 1}</span>
                <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-border bg-surface text-fg-muted">
                  <CategoryIcon category={o.cat} className="size-[17px]" />
                </span>
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block truncate text-[13.5px] font-semibold sm:text-[14px]">{o.title}</span>
                  <span className="mt-0.5 flex items-center gap-1.5 truncate text-[11.5px] text-fg-subtle max-lg:text-[12.5px]">
                    <span className="truncate">{o.org}</span>
                    <span aria-hidden="true">·</span>
                    <MapPin size={10} aria-hidden="true" className="shrink-0" />
                    <span className="truncate">{o.where}</span>
                  </span>
                </span>
                <span className="hidden shrink-0 text-[11.5px] tabular-nums text-fg-subtle xl:block">closes in {o.closes}</span>
                <ScoreBadge score={o.score} />
              </motion.li>
            ))}
          </ol>
        </LayoutGroup>
      </div>

      {/* A new-match alert that drops in below the console (decorative, covers nothing) */}
      <AnimatePresence>
        {alert && (
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0, y: 14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 380, damping: 30 }}
            className="pointer-events-none absolute left-5 top-full mt-3 hidden items-center gap-3 rounded-2xl border border-border bg-surface px-3.5 py-2.5 shadow-[0_18px_40px_-18px_oklch(0.25_0.04_155/0.45)] sm:flex"
          >
            <span className="grid size-8 place-items-center rounded-lg bg-accent text-accent-fg">
              <BellRinging size={16} weight="fill" />
            </span>
            <span className="leading-tight">
              <span className="block text-[12.5px] font-semibold">New 94% match</span>
              <span className="block text-[11.5px] text-fg-subtle">Build with AI Hackathon · closes in 5d</span>
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function ScoreBadge({ score }: { score: number }) {
  const tier = score >= 85 ? "high" : score >= 65 ? "mid" : "low";
  return (
    <span
      className={cn(
        "inline-flex h-8 min-w-[3.25rem] shrink-0 items-center justify-center rounded-lg px-2 text-[13.5px] font-semibold tabular-nums transition-colors duration-300",
        tier === "high" && "bg-accent text-accent-fg",
        tier === "mid" && "bg-accent-soft text-accent-ink",
        tier === "low" && "bg-surface-2 text-fg-subtle",
      )}
      aria-label={`${score}% match`}
    >
      <Percent value={score} />
    </span>
  );
}

/**
 * A counting percentage that tweens to its new value by writing the text directly (no React render per
 * frame). It replaces rolling digits here: restyling six of those on every re-rank was the heaviest
 * thing on the page after the page layers.
 */
function Percent({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotionSafe();
  const mv = useMotionValue(value);
  useEffect(() => {
    if (reduced) {
      mv.set(value);
      return;
    }
    const controls = animate(mv, value, { duration: 0.6, ease: EASE });
    return () => controls.stop();
  }, [value, mv, reduced]);
  useMotionValueEvent(mv, "change", (v) => {
    if (ref.current) ref.current.textContent = `${Math.round(v)}%`;
  });
  return <span ref={ref}>{value}%</span>;
}
