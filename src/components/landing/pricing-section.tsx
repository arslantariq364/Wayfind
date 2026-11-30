"use client";

// Pricing: two side-by-side cards (Free and Pro), with Pro highlighted and outlined.
// A Monthly / Annual switch rolls the prices (NumberFlow) and bursts emerald confetti
// when annual is turned on. Built on the project's own pieces (motion, phosphor icons,
// theme tokens) rather than shadcn/radix/lucide.

import { ArrowRight, Check, Star } from "@phosphor-icons/react";
import NumberFlow from "@number-flow/react";
import confetti from "canvas-confetti";
import { motion } from "motion/react";
import Link from "next/link";
import { useRef, useState, useSyncExternalStore } from "react";
import { SectionHeading } from "@/components/landing/section-heading";
import { cn } from "@/lib/utils";

type Plan = {
  id: string;
  name: string;
  /** Monthly price in USD. */
  monthly: number;
  /** Per-month price when billed annually. */
  yearly: number;
  note: { monthly: string; yearly: string };
  features: string[];
  description: string;
  cta: string;
  href: string;
  popular?: boolean;
  badge?: string;
};

const PLANS: Plan[] = [
  {
    id: "free",
    name: "Free",
    monthly: 0,
    yearly: 0,
    note: { monthly: "Free forever · no card needed", yearly: "Free forever · no card needed" },
    features: [
      "All eight categories, every source",
      "Smart CV & resume analysis",
      "Match scores for every listing",
      "In-app notifications for new matches",
      "Save and track applications",
      "5 new AI fit analyses per day (revisit saved analyses anytime)",
    ],
    description: "For every student getting started.",
    cta: "Start free",
    href: "/signup",
  },
  {
    id: "pro",
    name: "Pro",
    monthly: 4,
    yearly: 3,
    note: { monthly: "$4 billed monthly ($48 / year)", yearly: "$36 billed once a year (save $12 — 25% off)" },
    features: [
      "Everything in Free",
      "Unlimited AI fit analyses (no 5/day cap)",
      "Daily email digest of new matches",
      "Deadline reminders",
      "Resume feedback per opportunity",
      "Early access to new features",
    ],
    description: "For students applying seriously this season.",
    cta: "Join and get notified",
    href: "/signup",
    popular: true,
    badge: "Coming soon",
  },
];

const EMERALD = ["#10b981", "#34d399", "#6ee7b7", "#a7f3d0", "#047857"];

const noop = () => () => {};

export function PricingSection({ signedIn = false }: { signedIn?: boolean }) {
  const [annual, setAnnual] = useState(false);
  const switchRef = useRef<HTMLButtonElement>(null);
  const reduced = useSyncExternalStore(noop, () => window.matchMedia("(prefers-reduced-motion: reduce)").matches, () => false);

  const toggle = () => {
    const next = !annual;
    setAnnual(next);
    if (next && switchRef.current && !reduced) {
      const r = switchRef.current.getBoundingClientRect();
      confetti({
        particleCount: 50,
        spread: 60,
        origin: { x: (r.left + r.width / 2) / window.innerWidth, y: (r.top + r.height / 2) / window.innerHeight },
        colors: EMERALD,
        ticks: 200,
        gravity: 1.2,
        decay: 0.94,
        startVelocity: 30,
        shapes: ["circle"],
        disableForReducedMotion: true,
      });
    }
  };

  return (
    <section id="pricing" aria-labelledby="pricing-title" className="relative isolate scroll-mt-20 overflow-hidden px-4 pb-10 pt-4 sm:px-6 md:pb-12 md:pt-6 lg:px-10 xl:px-14">
      {/* soft accent wash behind the cards */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 top-[30%] -z-10 [mask-image:linear-gradient(to_right,transparent,black_15%,black_85%,transparent)]"
        style={{
          background:
            "radial-gradient(60% 55% at 50% 45%, color-mix(in oklab, var(--accent) 22%, transparent), transparent 70%)",
        }}
      />

      <SectionHeading
        id="pricing-title"
        title={
          <>
            Simple pricing.
            <br />
            Free to start.
          </>
        }
        subtitle="Every category and source is free with 5 new AI fit analyses per day. Pro adds unlimited AI analyses ($4/mo monthly or $36/yr billed annually) when it launches."
      />

      {/* Billing switch */}
      <div className="mt-7 flex flex-wrap items-center justify-center gap-3 text-sm font-medium">
        <span className={cn("transition-colors", annual ? "text-fg-muted" : "text-fg")}>Monthly ($4/mo)</span>
        <button
          ref={switchRef}
          type="button"
          role="switch"
          aria-checked={annual}
          aria-label="Annual billing"
          onClick={toggle}
          className={cn(
            "relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/25",
            annual ? "bg-accent" : "bg-border-strong",
          )}
        >
          <motion.span
            layout
            transition={{ type: "spring", stiffness: 500, damping: 32 }}
            className={cn("block size-6 rounded-full bg-surface shadow-[0_1px_3px_oklch(0.2_0.02_260/0.3)]", annual && "ml-auto")}
          />
        </button>
        <span className={cn("transition-colors", annual ? "text-fg" : "text-fg-muted")}>
          Annual <span className="text-accent-ink">($36/yr · save 25%)</span>
        </span>
      </div>

      {/* Cards */}
      <div className="mx-auto mt-8 grid w-full max-w-5xl grid-cols-1 gap-6 md:grid-cols-2 md:items-stretch">
        {PLANS.map((plan, index) => {
          const price = annual ? plan.yearly : plan.monthly;
          return (
            <motion.div
              key={plan.id}
              initial={reduced ? false : { y: 24, opacity: 0 }}
              whileInView={{ y: 0, opacity: 1 }}
              viewport={{ once: true, margin: "-10% 0px" }}
              transition={{ type: "spring", stiffness: 120, damping: 24, delay: reduced ? 0 : index * 0.08 }}
              className={cn(
                "relative flex flex-col rounded-[1.75rem] bg-surface p-7 text-center shadow-[var(--shadow)] md:p-8",
                plan.popular ? "z-10 ring-2 ring-accent" : "z-0 ring-1 ring-border",
              )}
            >
              {plan.popular && (
                <div className="absolute right-0 top-0 flex items-center gap-1 rounded-bl-2xl rounded-tr-[1.6rem] bg-accent px-3 py-1 text-xs font-semibold text-accent-fg">
                  <Star size={13} weight="fill" /> Popular
                </div>
              )}

              <div className="flex flex-1 flex-col">
                <p className="flex items-center justify-center gap-2 text-sm font-semibold uppercase tracking-[0.14em] text-fg-muted">
                  {plan.name}
                  {plan.badge && (
                    <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-semibold normal-case tracking-normal text-accent-ink">
                      {plan.badge}
                    </span>
                  )}
                </p>

                <div className="mt-6 flex items-center justify-center gap-x-2">
                  <span className="text-5xl font-bold tracking-tight">
                    <NumberFlow
                      value={price}
                      format={{ style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 0 }}
                      transformTiming={{ duration: 500, easing: "ease-out" }}
                      willChange
                      className="tabular-nums"
                    />
                  </span>
                  {price > 0 && (
                    <span className="text-sm font-semibold leading-6 tracking-wide text-fg-muted">/ month</span>
                  )}
                </div>
                <p className="mt-1 text-xs leading-5 text-fg-subtle">{annual ? plan.note.yearly : plan.note.monthly}</p>

                <ul className="mt-6 flex flex-col gap-2.5 text-left">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-2.5 text-[15px]">
                      <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-ink">
                        <Check size={11} weight="bold" />
                      </span>
                      <span className="text-fg-muted">{f}</span>
                    </li>
                  ))}
                </ul>

                <hr className="my-6 w-full border-border" />

                <Link
                  href={plan.id === "free" && signedIn ? "/dashboard" : plan.href}
                  className={cn(
                    "group mt-auto inline-flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-base font-semibold tracking-tight transition-all duration-300",
                    "hover:ring-2 hover:ring-accent hover:ring-offset-2 hover:ring-offset-surface",
                    plan.popular
                      ? "bg-accent text-accent-fg"
                      : "bg-surface text-fg ring-1 ring-border hover:bg-accent hover:text-accent-fg",
                  )}
                >
                  {plan.id === "free" && signedIn ? "Open your dashboard" : plan.cta}
                  <ArrowRight size={16} weight="bold" className="transition-transform group-hover:translate-x-0.5" />
                </Link>
                <p className="mt-5 text-xs leading-5 text-fg-subtle">{plan.description}</p>
              </div>
            </motion.div>
          );
        })}
      </div>

      <p className="mx-auto mt-7 max-w-xl text-center text-sm leading-relaxed text-fg-muted">
        Prices in USD. Free accounts include 5 new AI fit analyses per day (previously analyzed listings remain saved and free to reopen). Pro ($4/mo or $36 billed yearly) isn’t live yet, so nobody is charged today.
      </p>
    </section>
  );
}
