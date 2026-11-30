"use client";

// FAQ accordion as a stack of soft cards: the open one takes a mint tint and green edge, its plus turns
// into a cross, and the answer eases open beneath. One open at a time.

import { Plus } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import { useId, useState } from "react";
import { cn } from "@/lib/utils";
import { useReducedMotionSafe } from "@/lib/use-reduced-motion-safe";

type QA = { q: string; a: string };

const QA_LIST: QA[] = [
  {
    q: "What is Wayfind?",
    a: "One feed of internships, jobs, research programs, hackathons, scholarships, courses, coding contests and tech events, ranked against your resume. Instead of checking a dozen sites, you see what fits you first.",
  },
  {
    q: "Where do the opportunities come from?",
    a: "Official APIs and pages whose rules allow it: Devpost, MLH and Unstop for hackathons; Google Developer Groups chapters for events; Codeforces for contests; Microsoft Learn for free courses; Remotive and Arbeitnow for jobs and internships; and curated scholarships and research programs such as HEC, Chevening and Commonwealth. Every listing links to the original page so you apply at the source.",
  },
  {
    q: "What happens to my resume?",
    a: "Your resume file is never saved. We extract its plain text in memory from your PDF or Word document (.pdf, .doc, .docx) and Wayfind analyzes it once to fill in your profile: skills, level, education and interests. You can edit everything it extracts at any time.",
  },
  {
    q: "How is the match score calculated?",
    a: "Each listing gets a score from 0 to 100 based on skill overlap with your profile, the categories you follow, location or remote fit, the deadline, and whether the level suits you. Students don't see senior roles ranked high.",
  },
  {
    q: "Is Wayfind free, and can I pick my own categories?",
    a: "Yes. Wayfind is free forever with access to every category and 5 new AI fit analyses per day. During onboarding—and anytime in your Profile—you choose exactly which categories appear in your portal, or click Select all to see everything.",
  },
];

export function FaqList() {
  const [open, setOpen] = useState<number | null>(0);
  const reduced = useReducedMotionSafe();

  return (
    <div className="flex h-full flex-col gap-3">
      {QA_LIST.map((qa, i) => (
        <FaqItem key={qa.q} qa={qa} open={open === i} onToggle={() => setOpen(open === i ? null : i)} reduced={!!reduced} />
      ))}
    </div>
  );
}

function FaqItem({ qa, open, onToggle, reduced }: { qa: QA; open: boolean; onToggle: () => void; reduced: boolean }) {
  const id = useId();
  return (
    <div
      className={cn(
        "rounded-2xl border px-5 transition-[background-color,border-color,box-shadow] duration-300 sm:px-6",
        open
          ? "border-accent/35 bg-accent-soft/40 shadow-[0_18px_36px_-28px_var(--accent)]"
          : "border-border bg-surface hover:border-border-strong",
      )}
    >
      <h3>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={id}
          className="group flex w-full items-center justify-between gap-6 py-3.5 text-left sm:py-4"
        >
          <span
            className={cn(
              "text-[16.5px] font-medium tracking-[-0.02em] text-fg sm:text-[18px]",
            )}
          >
            {qa.q}
          </span>
          <span
            aria-hidden="true"
            className={cn(
              "grid size-8 shrink-0 place-items-center rounded-full border transition-[background-color,border-color,color,transform] duration-300",
              open
                ? "rotate-45 border-accent bg-accent text-accent-fg"
                : "border-border-strong text-fg-muted group-hover:border-fg/30 group-hover:text-fg",
            )}
          >
            <Plus size={14} weight="bold" />
          </span>
        </button>
      </h3>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={id}
            role="region"
            initial={reduced ? false : { height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={reduced ? undefined : { height: 0, opacity: 0 }}
            transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden"
          >
            <p className="pb-5 pr-2 text-pretty sm:pr-12 text-[15px] leading-relaxed text-fg-muted">{qa.a}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
