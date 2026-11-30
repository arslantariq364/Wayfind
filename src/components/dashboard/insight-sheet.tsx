"use client";

import {
  ArrowSquareOut,
  BookmarkSimple,
  CalendarBlank,
  ChatCircleDots,
  CheckCircle,
  Compass,
  Lightbulb,
  MapPin,
  Prohibit,
  ShieldCheck,
  Sparkle,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import { useId, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { CategoryIcon } from "@/components/category-icon";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClass } from "@/components/ui/button";
import { ScoreRing } from "@/components/ui/score-ring";
import { CATEGORY_META } from "@/lib/categories";
import { readFacts } from "@/lib/details";
import type { MatchEvaluation } from "@/lib/matching";
import { displayCategory, opportunityChips, opportunityTiming, workModeLabel } from "@/lib/opportunity-facts";
import { parseStructuredDescription } from "@/lib/opportunity-schema";
import type { Opportunity } from "@/lib/types";
import { useDialog } from "@/lib/use-dialog";
import { cn } from "@/lib/utils";
import { OpportunityLogo } from "./opportunity-logo";

type Status = "saved" | "applied" | null;

const ASSISTANT_QUICK_QUESTIONS = [
  "How well does my profile fit this opportunity?",
  "What skill gaps should I close before applying?",
  "Draft a tailored application pitch for this",
] as const;

const noop = () => () => {};

export function InsightSheet({
  open,
  onClose,
  opp,
  status,
  saving = false,
  mappable = false,
  onSaveToggle,
  onAppliedToggle,
  onAskAI,
  onOpenMap,
}: {
  open: boolean;
  onClose: () => void;
  opp: Opportunity & { score?: number; reasons?: string[]; evaluation?: MatchEvaluation };
  status: Status;
  saving?: boolean;
  mappable?: boolean;
  onSaveToggle: () => void;
  onAppliedToggle: () => void;
  onAskAI: (initialPrompt?: string) => void;
  onOpenMap?: () => void;
}) {
  const headingId = useId();
  const sheetRef = useRef<HTMLElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const mounted = useSyncExternalStore(noop, () => true, () => false);

  const [coachInsight, setCoachInsight] = useState<{
    strengths?: string[];
    weaknesses?: string[];
    recommendations?: string[];
    gaps?: string[];
    tips?: string[];
  } | null>(null);
  const [loadingCoach, setLoadingCoach] = useState(false);
  const [coachError, setCoachError] = useState<string | null>(null);

  const fetchCourseCoach = async () => {
    setLoadingCoach(true);
    setCoachError(null);
    try {
      const res = await fetch(`/api/opportunities/${opp.id}/insight`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Coach analysis unavailable");
      setCoachInsight(data.insight);
    } catch (e) {
      setCoachError((e as Error).message);
    } finally {
      setLoadingCoach(false);
    }
  };

  useDialog({
    open,
    onClose,
    containerRef: sheetRef,
    initialFocusRef: closeBtnRef,
    lockScroll: true,
    trapFocus: true,
    restoreFocus: true,
  });

  if (!mounted) return null;

  const kind = displayCategory(opp);
  const timing = opportunityTiming(opp);
  const chips = opportunityChips(opp);
  const structured = parseStructuredDescription(opp.description);
  const legacyFacts = structured ? { points: structured.highlights, body: "" } : readFacts(opp.description);
  const points = legacyFacts.points;
  const body = legacyFacts.body;
  const ctaLabel = opp.category === "courses" ? "View course" : opp.category === "competitions" ? "Register" : "Apply now";

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-labelledby={headingId}>
          <motion.div
            className="absolute inset-0 bg-black/40 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.aside
            ref={sheetRef}
            tabIndex={-1}
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 320, damping: 34 }}
            className="absolute inset-y-0 right-0 flex h-[100dvh] w-full max-w-lg flex-col border-l border-border/80 bg-surface shadow-2xl outline-none"
          >
            {/* Header */}
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/80 bg-surface/90 backdrop-blur-md px-5 py-3.5 max-lg:pt-[max(0.875rem,env(safe-area-inset-top))] sm:px-6">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1 text-xs font-bold text-accent-ink ring-1 ring-accent/25">
                <CategoryIcon category={kind} className="size-3.5" weight="bold" />
                {CATEGORY_META[kind].singular}
              </span>
              <button
                ref={closeBtnRef}
                type="button"
                onClick={onClose}
                aria-label="Close opportunity details"
                className="grid size-9 place-items-center rounded-xl text-fg-muted transition-all hover:bg-surface-2 hover:text-fg active:scale-95 max-lg:size-11"
              >
                <X size={18} weight="bold" />
              </button>
            </div>

            {/* Body */}
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6 sm:py-6">
              <div className="flex items-start gap-3.5">
                <OpportunityLogo opp={opp} size="lg" />
                <div className="min-w-0 flex-1">
                  {opp.organization && <p className="text-sm text-fg-muted">{opp.organization}</p>}
                  <h2 id={headingId} className="mt-0.5 text-lg font-semibold leading-snug tracking-tight sm:text-xl">
                    {opp.title}
                  </h2>
                </div>
                {typeof opp.score === "number" && <ScoreRing score={opp.score} size={50} />}
              </div>

              {/* Location & key chips */}
              <div className="mt-4 flex flex-wrap items-center gap-1.5">
                {opp.location && mappable && onOpenMap ? (
                  <button
                    type="button"
                    onClick={onOpenMap}
                    className="inline-flex max-w-full items-start gap-1 rounded-full bg-accent-soft px-2.5 py-1 text-left text-xs font-medium text-accent-ink ring-1 ring-accent/25 transition-colors hover:ring-accent/60 max-lg:min-h-9"
                  >
                    <MapPin size={12} weight="fill" aria-hidden="true" className="mt-0.5 shrink-0" />
                    <span className="min-w-0 [overflow-wrap:anywhere] underline decoration-accent/50 decoration-dotted underline-offset-2">{opp.location}</span>
                  </button>
                ) : opp.location ? (
                  <Badge>
                    <MapPin size={11} aria-hidden="true" /> {opp.location}
                  </Badge>
                ) : null}
                {(() => {
                  const mode = workModeLabel(opp);
                  return mode ? <Badge>{mode}</Badge> : null;
                })()}
                {chips.map((c) => (
                  <Badge key={`${c.kind}-${c.text}`} tone={c.tone === "accent" ? "accent" : "outline"}>
                    {c.kind === "reward" ? `${c.label}: ${c.text}` : c.text}
                  </Badge>
                ))}
              </div>

              {/* Schedule */}
              <div className="mt-4 rounded-2xl border border-border bg-surface p-3.5">
                <div className="flex items-start gap-2.5">
                  <CalendarBlank size={18} className="mt-0.5 shrink-0 text-accent-ink" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold">{timing.primary}</p>
                      <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] max-lg:text-xs font-medium text-fg-muted">
                        {timing.status}
                      </span>
                    </div>
                    {timing.secondary && <p className="mt-0.5 text-xs text-fg-muted">{timing.secondary}</p>}
                    {timing.countdown && (
                      <p suppressHydrationWarning className="mt-0.5 text-xs font-medium text-accent-ink">
                        {timing.countdown}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* 6-Layer Deterministic Eligibility & Score Breakdown (zero LLM calls) */}
              {opp.evaluation ? (
                <section aria-label="Eligibility and match breakdown" className="mt-5 rounded-2xl border border-border bg-surface p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">
                      Eligibility &amp; match breakdown
                    </p>
                    {opp.evaluation.eligibility.status === "eligible" && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600/12 px-2.5 py-0.5 text-[11px] max-lg:text-xs font-semibold text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
                        <ShieldCheck size={12} weight="fill" aria-hidden="true" /> Eligible
                      </span>
                    )}
                    {opp.evaluation.eligibility.status === "conditional" && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-warn/12 px-2.5 py-0.5 text-[11px] max-lg:text-xs font-semibold text-[color-mix(in_oklch,var(--warn),var(--fg)_35%)]">
                        <WarningCircle size={12} weight="fill" aria-hidden="true" /> Conditional fit
                      </span>
                    )}
                    {opp.evaluation.eligibility.status === "ineligible" && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-danger/12 px-2.5 py-0.5 text-[11px] max-lg:text-xs font-semibold text-danger">
                        <Prohibit size={12} weight="fill" aria-hidden="true" /> Not eligible
                      </span>
                    )}
                  </div>

                  {/* Layer 1: Hard blockers & soft warnings */}
                  {(opp.evaluation.eligibility.blockers.length > 0 || opp.evaluation.eligibility.warnings.length > 0) && (
                    <ul className="mt-3 grid gap-1.5">
                      {opp.evaluation.eligibility.blockers.map((b) => (
                        <li
                          key={`${b.rule}-${b.detail}`}
                          className="flex items-start gap-2 rounded-xl bg-danger/8 px-2.5 py-1.5 text-[12.5px] leading-snug text-danger"
                        >
                          <Prohibit size={14} weight="fill" className="mt-0.5 shrink-0" aria-hidden="true" />
                          <span>
                            <span className="font-semibold">{b.label}:</span> {b.detail}
                          </span>
                        </li>
                      ))}
                      {opp.evaluation.eligibility.warnings.map((w) => (
                        <li
                          key={`${w.rule}-${w.detail}`}
                          className="flex items-start gap-2 rounded-xl bg-warn/10 px-2.5 py-1.5 text-[12.5px] leading-snug text-[color-mix(in_oklch,var(--warn),var(--fg)_35%)]"
                        >
                          <WarningCircle size={14} weight="fill" className="mt-0.5 shrink-0" aria-hidden="true" />
                          <span>
                            <span className="font-semibold">{w.label}:</span> {w.detail}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {/* Core qualification layers score breakdown */}
                  <div className="mt-3.5 grid gap-2">
                    {[
                      { label: "Skills & technical depth", data: opp.evaluation.layers.skills },
                      { label: "Domain & career goals", data: opp.evaluation.layers.domain },
                      { label: "Experience & education fit", data: opp.evaluation.layers.experience },
                      { label: "Geography & work mode", data: opp.evaluation.layers.geography },
                    ].map(({ label, data }) => {
                      const pct = data.max > 0 ? Math.min(100, Math.round((data.earned / data.max) * 100)) : 0;
                      return (
                        <div key={label} className="grid gap-1">
                          <div className="flex items-center justify-between text-[11.5px] max-lg:text-xs">
                            <span className="text-fg-muted">{label}</span>
                            <span className="font-mono tabular-nums text-fg">
                              {Math.round(data.earned)} / {data.max}
                            </span>
                          </div>
                          <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                            <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Matched vs missing required skills */}
                  {(opp.evaluation.layers.skills.matchedRequired.length > 0 ||
                    opp.evaluation.layers.skills.missingRequired.length > 0 ||
                    opp.evaluation.layers.skills.matchedGaps.length > 0) && (
                    <div className="mt-3.5 flex flex-wrap gap-1.5 border-t border-border pt-3">
                      {opp.evaluation.layers.skills.matchedRequired.map((s) => (
                        <span
                          key={`req-${s}`}
                          className="rounded-md bg-emerald-600/12 px-2 py-0.5 text-[11px] max-lg:text-xs font-medium text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300"
                        >
                          ✓ {s}
                        </span>
                      ))}
                      {opp.evaluation.layers.skills.matchedGaps.map((s) => (
                        <span
                          key={`gap-${s}`}
                          className="rounded-md bg-accent-soft px-2 py-0.5 text-[11px] max-lg:text-xs font-medium text-accent-ink"
                        >
                          + learns {s}
                        </span>
                      ))}
                      {opp.evaluation.layers.skills.missingRequired.slice(0, 5).map((s) => (
                        <span
                          key={`miss-${s}`}
                          className="rounded-md border border-border bg-bg-subtle px-2 py-0.5 text-[11px] max-lg:text-xs text-fg-subtle"
                        >
                          Missing: {s}
                        </span>
                      ))}
                    </div>
                  )}
                </section>
              ) : (
                opp.reasons &&
                opp.reasons.length > 0 && (
                  <section aria-label="Why this matches you" className="mt-5 rounded-2xl border border-accent/25 bg-accent-soft/35 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wider text-accent-ink">Why it matches your profile</p>
                    <ul className="mt-2.5 grid gap-1.5">
                      {opp.reasons.map((r) => (
                        <li key={r} className="flex items-start gap-2 text-[13px] leading-snug text-fg">
                          <CheckCircle size={15} weight="fill" className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
                          <span>{r}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )
              )}

              {/* Course Fit Coach Section */}
              <section aria-label="Course Fit Coach" className="mt-5 rounded-2xl border border-accent/30 bg-surface p-4 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2">
                    <span className="grid size-7 place-items-center rounded-lg bg-accent-soft text-accent-ink">
                      <Sparkle size={15} weight="fill" />
                    </span>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-fg">
                      {opp.category === "courses" ? "Course Fit Coach" : "AI Fit Coach"}
                    </h3>
                  </div>
                  {!coachInsight && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={loadingCoach}
                      onClick={fetchCourseCoach}
                      className="h-8 gap-1.5 text-xs font-medium max-lg:h-10"
                    >
                      <Sparkle size={13} weight="fill" className={loadingCoach ? "animate-spin" : "text-accent"} />
                      {loadingCoach ? "Analyzing fit…" : "Analyze fit & readiness"}
                    </Button>
                  )}
                </div>

                {coachError && (
                  <p className="mt-3 text-xs text-rose-600 dark:text-rose-400">
                    {coachError}
                  </p>
                )}

                {coachInsight && (
                  <div className="mt-4 grid gap-4 divide-y divide-border/60 pt-1">
                    {/* Strengths heading in GREEN */}
                    {(coachInsight.strengths?.length ?? 0) > 0 && (
                      <div className="pt-3 first:pt-0">
                        <h4 className="flex items-center gap-1.5 text-[13.5px] font-bold text-emerald-600 dark:text-emerald-400">
                          <CheckCircle size={15} weight="bold" /> Strengths
                        </h4>
                        <ul className="mt-2 space-y-1.5 pl-5 list-disc text-xs text-fg">
                          {coachInsight.strengths!.map((s, idx) => (
                            <li key={idx} className="leading-relaxed">
                              {s}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Weaknesses heading in RED */}
                    {((coachInsight.weaknesses?.length ?? 0) > 0 || (coachInsight.gaps?.length ?? 0) > 0) && (
                      <div className="pt-3">
                        <h4 className="flex items-center gap-1.5 text-[13.5px] font-bold text-rose-600 dark:text-rose-400">
                          <WarningCircle size={15} weight="bold" /> Weaknesses
                        </h4>
                        <ul className="mt-2 space-y-1.5 pl-5 list-disc text-xs text-fg">
                          {(coachInsight.weaknesses ?? coachInsight.gaps!).map((w, idx) => (
                            <li key={idx} className="leading-relaxed">
                              {w}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Recommendations: what to learn to achieve this */}
                    {((coachInsight.recommendations?.length ?? 0) > 0 || (coachInsight.tips?.length ?? 0) > 0) && (
                      <div className="pt-3">
                        <h4 className="flex items-center gap-1.5 text-[13.5px] font-bold text-accent-ink">
                          <Lightbulb size={15} weight="bold" /> Recommendations (what to learn to achieve this)
                        </h4>
                        <ul className="mt-2 space-y-1.5 pl-5 list-disc text-xs text-fg">
                          {(coachInsight.recommendations ?? coachInsight.tips!).map((r, idx) => (
                            <li key={idx} className="leading-relaxed">
                              {r}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </section>

              {/* Key facts */}
              {points.length > 0 && (
                <section aria-label="Highlights" className="mt-5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">Key details</h3>
                  <ul className="mt-2.5 grid gap-2">
                    {points.map((p) => {
                      const at = p.indexOf(": ");
                      const label = at > 0 && at <= 18 ? p.slice(0, at) : null;
                      return (
                        <li key={p} className="flex items-start gap-2 text-sm leading-relaxed text-fg-muted">
                          <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />
                          <span className="min-w-0 [overflow-wrap:anywhere]">
                            {label ? (
                              <>
                                <span className="font-medium text-fg">{label}:</span> {p.slice(at + 2)}
                              </>
                            ) : (
                              p
                            )}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}

              {/* Structured JSON Requirements & Eligibility (when enriched) */}
              {structured ? (
                <div className="mt-5 grid gap-5">
                  {structured.summary && (
                    <section aria-label="Summary">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">Summary</h3>
                      <p className="mt-2 text-sm leading-relaxed text-fg-muted">{structured.summary}</p>
                    </section>
                  )}

                  {(structured.eligibility.rules.length > 0 ||
                    structured.eligibility.eligible_countries.length > 0 ||
                    structured.eligibility.work_authorization_required ||
                    structured.eligibility.open_to_pakistan !== "unknown" ||
                    structured.eligibility.visa_sponsorship !== "unknown") && (
                    <section aria-label="Eligibility rules" className="rounded-2xl border border-border bg-surface p-4">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">Eligibility rules</h3>
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {structured.eligibility.open_to_pakistan === "yes" && <Badge tone="accent">Open to Pakistan</Badge>}
                        {structured.eligibility.open_to_pakistan === "no" && <Badge tone="outline">Restricted region</Badge>}
                        {structured.eligibility.visa_sponsorship === "yes" && <Badge tone="accent">Visa sponsorship</Badge>}
                        {structured.eligibility.visa_sponsorship === "no" && <Badge tone="outline">No visa sponsorship</Badge>}
                        {structured.eligibility.work_authorization_required && (
                          <Badge tone="outline">{structured.eligibility.work_authorization_required}</Badge>
                        )}
                        {structured.eligibility.eligible_countries.slice(0, 4).map((c) => (
                          <Badge key={c} tone="outline">
                            {c}
                          </Badge>
                        ))}
                        {structured.eligibility.min_gpa && <Badge tone="outline">Min GPA: {structured.eligibility.min_gpa}</Badge>}
                        {structured.eligibility.team_size && <Badge tone="outline">Team: {structured.eligibility.team_size}</Badge>}
                      </div>
                      {structured.eligibility.rules.length > 0 && (
                        <ul className="mt-3 grid gap-1.5">
                          {structured.eligibility.rules.map((r) => (
                            <li key={r} className="flex items-start gap-2 text-[13px] leading-relaxed text-fg-muted">
                              <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />
                              <span>{r}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>
                  )}

                  {(structured.requirements.required_skills.length > 0 ||
                    structured.requirements.preferred_skills.length > 0 ||
                    structured.requirements.other_requirements.length > 0 ||
                    structured.requirements.education_level !== "unknown" ||
                    structured.requirements.min_experience_years !== null ||
                    structured.requirements.languages.length > 0) && (
                    <section aria-label="Requirements" className="rounded-2xl border border-border bg-surface p-4">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">Requirements</h3>
                      <div className="mt-2.5 flex flex-wrap gap-1.5 text-xs">
                        {structured.requirements.education_level !== "unknown" && (
                          <Badge tone="outline">Education: {structured.requirements.education_level.replace("_", " ")}</Badge>
                        )}
                        {structured.requirements.min_experience_years !== null && (
                          <Badge tone="outline">
                            Experience: {structured.requirements.min_experience_years}
                            {structured.requirements.max_experience_years ? `–${structured.requirements.max_experience_years}` : "+"} yrs
                          </Badge>
                        )}
                        {structured.requirements.enrollment_required === true && <Badge tone="outline">Current student required</Badge>}
                        {structured.requirements.languages.map((l) => (
                          <Badge key={`${l.language}-${l.level}`} tone="outline">
                            {l.language}
                            {l.level !== "unspecified" ? ` (${l.level})` : ""}
                          </Badge>
                        ))}
                      </div>
                      {structured.requirements.required_skills.length > 0 && (
                        <div className="mt-3">
                          <p className="text-[11px] max-lg:text-xs font-medium text-fg-subtle">Required skills</p>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {structured.requirements.required_skills.map((s) => (
                              <span key={s} className="rounded-md bg-accent-soft px-2 py-0.5 text-[11px] max-lg:text-xs font-medium text-accent-ink">
                                {s}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                      {structured.requirements.preferred_skills.length > 0 && (
                        <div className="mt-3">
                          <p className="text-[11px] max-lg:text-xs font-medium text-fg-subtle">Preferred skills</p>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {structured.requirements.preferred_skills.map((s) => (
                              <span key={s} className="rounded-md border border-border bg-bg-subtle px-2 py-0.5 text-[11px] max-lg:text-xs text-fg-muted">
                                {s}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                      {structured.requirements.other_requirements.length > 0 && (
                        <ul className="mt-3 grid gap-1.5">
                          {structured.requirements.other_requirements.map((r) => (
                            <li key={r} className="flex items-start gap-2 text-[13px] leading-relaxed text-fg-muted">
                              <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />
                              <span>{r}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>
                  )}

                  {structured.deliverables_or_tasks.length > 0 && (
                    <section aria-label="Responsibilities">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">What you&apos;ll do</h3>
                      <ul className="mt-2 grid gap-1.5">
                        {structured.deliverables_or_tasks.map((t) => (
                          <li key={t} className="flex items-start gap-2 text-sm leading-relaxed text-fg-muted">
                            <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />
                            <span>{t}</span>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}
                </div>
              ) : (
                body && (
                  <section aria-label="Description" className="mt-5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">About</h3>
                    <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-fg-muted [overflow-wrap:anywhere]">{body}</p>
                  </section>
                )
              )}

              {/* Tags */}
              {opp.tags.length > 0 && (
                <div className="mt-5 flex flex-wrap gap-1.5" aria-label="Topics and skills">
                  {opp.tags.slice(0, 14).map((t) => (
                    <span key={t} className="rounded-md border border-border bg-surface px-2 py-0.5 text-[11px] max-lg:text-xs text-fg-muted">
                      {t}
                    </span>
                  ))}
                </div>
              )}

              {/* Unified Wayfind Assistant entry point (opens the same Assistant drawer instead of a separate duplicate UI) */}
              <section
                aria-label="Wayfind Assistant"
                className="mt-7 overflow-hidden rounded-[1.5rem] border border-accent/30 bg-gradient-to-br from-accent-soft/55 via-accent-soft/25 to-surface p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl bg-accent text-accent-fg shadow-xs">
                      <Compass size={17} weight="fill" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold tracking-tight text-fg">
                        Ask Wayfind Assistant about this {CATEGORY_META[opp.category].singular.toLowerCase()}
                      </p>
                      <p className="mt-0.5 text-xs leading-relaxed text-fg-muted">
                        Open this listing in Wayfind Assistant to check your fit, skill gaps, and application strategy.
                      </p>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="accent"
                    className="max-lg:h-11"
                    onClick={() => {
                      onClose();
                      onAskAI();
                    }}
                  >
                    <ChatCircleDots size={15} weight="fill" /> Open in Assistant
                  </Button>
                </div>

                <div className="mt-3.5 flex flex-wrap gap-1.5 border-t border-accent/20 pt-3">
                  {ASSISTANT_QUICK_QUESTIONS.map((qText) => (
                    <button
                      key={qText}
                      type="button"
                      onClick={() => {
                        onClose();
                        onAskAI(qText);
                      }}
                      className="rounded-xl border border-border/80 bg-surface px-3 py-1.5 text-left text-xs font-semibold max-lg:min-h-11 max-lg:py-2 text-fg transition-all hover:border-accent/40 hover:bg-accent-soft hover:text-accent-ink active:scale-95"
                    >
                      {qText}
                    </button>
                  ))}
                </div>
              </section>
            </div>

            {/* Footer actions */}
            <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-border/80 bg-surface/90 backdrop-blur-md px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3.5 sm:px-6">
              <Button
                variant={status ? "secondary" : "outline"}
                size="md"
                disabled={saving}
                aria-pressed={!!status}
                onClick={onSaveToggle}
                className={cn("max-lg:h-11 max-sm:flex-1", status && "bg-accent-soft text-accent-ink ring-1 ring-accent/30 font-semibold hover:bg-accent-soft/80")}
              >
                <BookmarkSimple size={15} weight={status ? "fill" : "regular"} />
                {status ? "Saved" : "Save"}
              </Button>
              <Button
                variant="outline"
                size="md"
                disabled={saving}
                aria-pressed={status === "applied"}
                onClick={onAppliedToggle}
                className={cn(
                  "max-lg:h-11 max-sm:flex-1",
                  status === "applied" &&
                    "border-accent/40 bg-accent-soft text-accent-ink ring-1 ring-accent/30 font-semibold",
                )}
              >
                <CheckCircle size={15} weight={status === "applied" ? "fill" : "regular"} />
                {status === "applied" ? "Applied" : "Mark applied"}
              </Button>
              <a
                href={opp.url}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonClass("primary", "md", "ml-auto active:scale-95 transition-all shadow-2xs font-semibold max-lg:h-11 max-sm:w-full")}
              >
                {ctaLabel} <ArrowSquareOut size={15} />
              </a>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
