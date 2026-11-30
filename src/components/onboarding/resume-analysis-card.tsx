"use client";

import {
  Briefcase,
  Buildings,
  CaretDown,
  CaretUp,
  Check,
  CheckCircle,
  GraduationCap,
  MapPin,
  Target,
  WarningCircle,
} from "@phosphor-icons/react";
import { motion } from "motion/react";
import { useState } from "react";
import { isNotResumeAnalysis, NOT_A_RESUME_HEADLINE, type ResumeAnalysis } from "@/lib/types";
import { cn } from "@/lib/utils";

const INITIAL_SKILLS_VISIBLE = 16;

function formatExperienceYears(years?: number): string {
  if (typeof years !== "number" || !Number.isFinite(years) || years <= 0) {
    return "0 years";
  }
  const rounded = Math.round(years * 10) / 10;
  return rounded === 1 ? "1 year" : `${rounded} years`;
}

export function ResumeAnalysisSummary({
  analysis,
  compact = false,
}: {
  analysis: ResumeAnalysis;
  compact?: boolean;
}) {
  const [showAllSkills, setShowAllSkills] = useState(false);

  const isNotResume = isNotResumeAnalysis(analysis);

  if (isNotResume) {
    return (
      <motion.div
        role="status"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 260, damping: 26 }}
        className="overflow-hidden rounded-[1.75rem] border border-warn/40 bg-warn/10 p-5 shadow-[var(--shadow)] sm:p-6"
      >
        <div className="flex items-start gap-3.5">
          <span className="mt-0.5 grid size-11 shrink-0 place-items-center rounded-2xl bg-warn/20 text-fg">
            <WarningCircle size={22} weight="fill" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-base font-semibold tracking-tight text-fg">
                {analysis.headline || NOT_A_RESUME_HEADLINE}
              </p>
              <span className="rounded-full bg-warn/20 px-2.5 py-0.5 text-[11px] font-medium text-fg">
                Invalid CV
              </span>
            </div>
            <p className="mt-1.5 text-sm leading-relaxed text-fg-muted">
              Upload a valid PDF or Word CV above, or continue and enter your details manually.
            </p>
          </div>
        </div>
      </motion.div>
    );
  }

  const skills = analysis.skills ?? [];
  const interests = analysis.interests ?? [];
  const gaps = analysis.gaps ?? [];
  const goal = analysis.goal?.trim() || "";
  const education = analysis.education?.trim() || "";
  const university = analysis.university?.trim() || "";
  const loc = analysis.location?.trim() || "";
  const country = analysis.country?.trim() || "";
  const locationLabel =
    loc && country && !loc.toLowerCase().includes(country.toLowerCase())
      ? `${loc}, ${country}`
      : loc || country;
  const expYears =
    typeof analysis.experience_years === "number" && Number.isFinite(analysis.experience_years)
      ? Math.max(0, Math.round(analysis.experience_years * 10) / 10)
      : 0;
  const expLabel = formatExperienceYears(expYears);

  const detailItems = [
    education ? { icon: GraduationCap, label: "Education", value: education } : null,
    university ? { icon: Buildings, label: "University", value: university } : null,
    locationLabel ? { icon: MapPin, label: "Location", value: locationLabel } : null,
    { icon: Briefcase, label: "Experience", value: expLabel },
  ].filter(Boolean) as { icon: typeof GraduationCap; label: string; value: string }[];

  const visibleSkills = showAllSkills ? skills : skills.slice(0, INITIAL_SKILLS_VISIBLE);
  const hiddenSkillsCount = Math.max(0, skills.length - INITIAL_SKILLS_VISIBLE);

  const stats = [
    { value: String(skills.length), label: skills.length === 1 ? "Skill" : "Skills" },
    { value: String(interests.length), label: interests.length === 1 ? "Interest field" : "Interest fields" },
    { value: `${expYears} yrs`, label: "Experience" },
  ];

  return (
    <motion.section
      role="status"
      aria-live="polite"
      initial={{ opacity: 0, y: 14, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 240, damping: 26 }}
      className="overflow-hidden rounded-[1.75rem] border border-accent/35 bg-surface shadow-[var(--shadow)]"
    >
      {/* Celebratory success banner */}
      <div className="relative overflow-hidden border-b border-accent/20 bg-gradient-to-br from-accent-soft/75 via-accent-soft/45 to-surface px-5 py-5 sm:px-7 sm:py-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 size-44 rounded-full bg-accent/15 blur-3xl"
        />
        <div className="relative flex items-start gap-4">
          <motion.span
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: "spring", stiffness: 360, damping: 20, delay: 0.06 }}
            className="relative mt-0.5 grid size-11 shrink-0 place-items-center rounded-2xl bg-accent text-accent-fg shadow-sm"
          >
            <CheckCircle size={23} weight="fill" aria-hidden="true" />
          </motion.span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold tracking-tight text-fg sm:text-[17px]">
                CV analyzed successfully
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full border border-accent/30 bg-surface/85 px-2.5 py-0.5 text-[11px] font-medium text-accent-ink">
                <Check size={11} weight="bold" aria-hidden="true" /> Profile prefilled
              </span>
            </div>
            <p className="mt-1 text-[13.5px] leading-relaxed text-fg-muted">
              Wayfind extracted{" "}
              <span className="font-semibold text-fg">{skills.length} skills</span>
              {interests.length > 0 && (
                <>
                  {" "}and <span className="font-semibold text-fg">{interests.length} interest fields</span>
                </>
              )}
              . Review what was extracted below and edit any field in the next steps.
            </p>
          </div>
        </div>

        {/* Extracted counts strip */}
        <div className="relative mt-5 grid grid-cols-3 gap-2.5 sm:gap-3">
          {stats.map((stat, idx) => (
            <motion.div
              key={stat.label}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 + idx * 0.05, duration: 0.3 }}
              className="rounded-2xl border border-accent/20 bg-surface/85 px-3.5 py-3 backdrop-blur-sm"
            >
              <p className="font-mono text-xl font-semibold tabular-nums tracking-tight text-accent-ink sm:text-2xl">
                {stat.value}
              </p>
              <p className="mt-0.5 text-[11.5px] font-medium text-fg-muted sm:text-xs">{stat.label}</p>
            </motion.div>
          ))}
        </div>
      </div>

      {/* Exact 7 extracted fields */}
      <div className={cn("grid gap-5 px-5 py-5 sm:px-7 sm:py-6", compact && "gap-4 py-5")}>
        {/* Predicted One-Line Goal */}
        {goal && (
          <div className="rounded-2xl border border-border bg-bg-subtle/75 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-accent-ink">
                <Target size={14} weight="duotone" aria-hidden="true" /> Predicted goal
              </p>
              {analysis.full_name && (
                <span className="rounded-full bg-surface px-2.5 py-0.5 text-[11.5px] font-medium text-fg-muted ring-1 ring-border">
                  {analysis.full_name}
                </span>
              )}
            </div>
            <p className="mt-2 text-[14.5px] font-medium leading-relaxed text-fg">{goal}</p>
          </div>
        )}

        {/* Education, University, Location, Experience */}
        {detailItems.length > 0 && (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {detailItems.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  className="flex items-start gap-3 rounded-2xl border border-border/85 bg-surface px-3.5 py-3"
                >
                  <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl bg-accent-soft/75 text-accent-ink">
                    <Icon size={16} weight="duotone" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-fg-subtle">
                      {item.label}
                    </p>
                    <p className="mt-0.5 text-[13.5px] font-medium leading-snug text-fg">
                      {item.value}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* All Extracted Skills */}
        {skills.length > 0 && (
          <div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">
                Skills ({skills.length})
              </p>
              {hiddenSkillsCount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAllSkills((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-medium text-accent-ink transition-colors hover:bg-accent-soft/60"
                >
                  {showAllSkills ? (
                    <>
                      Show less <CaretUp size={12} weight="bold" aria-hidden="true" />
                    </>
                  ) : (
                    <>
                      Show all {skills.length} <CaretDown size={12} weight="bold" aria-hidden="true" />
                    </>
                  )}
                </button>
              )}
            </div>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {visibleSkills.map((skill) => (
                <span
                  key={skill}
                  className="rounded-lg border border-border bg-surface-2/80 px-2.5 py-1 text-xs font-medium text-fg"
                >
                  {skill}
                </span>
              ))}
              {!showAllSkills && hiddenSkillsCount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAllSkills(true)}
                  className="rounded-lg border border-accent/30 bg-accent-soft/60 px-2.5 py-1 text-xs font-semibold text-accent-ink transition-colors hover:bg-accent-soft"
                >
                  +{hiddenSkillsCount} more
                </button>
              )}
            </div>
          </div>
        )}

        {/* Extracted Interest Fields */}
        {interests.length > 0 && (
          <div className="border-t border-border/80 pt-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">
              Interest fields ({interests.length})
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {interests.map((interest) => (
                <span
                  key={interest}
                  className="rounded-full border border-accent/25 bg-accent-soft/55 px-2.5 py-1 text-xs font-medium text-accent-ink"
                >
                  {interest}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Missing Skills Identified for Goal & Course Matching */}
        {gaps.length > 0 && (
          <div className="border-t border-border/80 pt-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">
              Missing skills for your goal ({gaps.length})
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {gaps.map((gap) => (
                <span
                  key={gap}
                  className="rounded-lg border border-accent/30 bg-surface px-2.5 py-1 text-xs font-medium text-fg"
                >
                  {gap}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </motion.section>
  );
}
