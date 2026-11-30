"use client";

// Profile editor:
// - Desktop (lg+): pinned left rail with live profile strength & section nav.
// - Mobile/tablet (< lg): compact profile strength card + in-flow quick-jump section bar
//   so navigation never sticks over or covers form content while scrolling.
// - Profile strength reflects current draft & newly analyzed resume state in real time.
// - Save bar floats sticky only when there are unsaved changes, an in-flight save, or feedback.

import { Bell, CheckCircle, Circle, FileText, ListChecks, SquaresFour, Trash, UserCircle } from "@phosphor-icons/react";
import type { Icon } from "@phosphor-icons/react";
import { motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  AboutSection,
  CategoriesSection,
  SkillsSection,
  Switch,
  draftFromProfile,
  mergeAnalysis,
  saveProfile,
  type ProfileDraft,
} from "@/components/onboarding/profile-sections";
import { ResumeAnalysisSummary } from "@/components/onboarding/resume-analysis-card";
import { ResumeUploader } from "@/components/onboarding/resume-uploader";
import { Button } from "@/components/ui/button";
import { isNotResumeAnalysis, NOT_A_RESUME_HEADLINE, type Profile, type ResumeAnalysis } from "@/lib/types";
import { cn } from "@/lib/utils";

const SECTIONS: { id: string; label: string; short: string; icon: Icon }[] = [
  { id: "resume", label: "Resume", short: "Resume", icon: FileText },
  { id: "about", label: "About you", short: "About", icon: UserCircle },
  { id: "skills", label: "Skills & goals", short: "Skills", icon: ListChecks },
  { id: "categories", label: "Categories", short: "Categories", icon: SquaresFour },
  { id: "notifications", label: "Notifications", short: "Alerts", icon: Bell },
];

function computeStrength(draft: ProfileDraft, resumePath: string | null, analysis: ResumeAnalysis | null) {
  const checks = [
    { label: "Add your name", section: "about", done: !!draft.full_name.trim() },
    {
      label: "Upload a resume",
      section: "resume",
      done: !!resumePath || (!!analysis && analysis.is_resume === true && !isNotResumeAnalysis(analysis)),
    },
    { label: "Set your current level", section: "about", done: !!draft.current_level.trim() },
    { label: "Add your education", section: "about", done: !!draft.education.trim() },
    { label: "Add your city", section: "about", done: !!draft.location.trim() },
    { label: "List at least 3 skills", section: "skills", done: draft.skills.length >= 3 },
    { label: "Add an interest", section: "skills", done: draft.interests.length >= 1 },
    { label: "Write your goals", section: "skills", done: !!draft.goals.trim() },
    { label: "Select a portal category", section: "categories", done: draft.preferred_categories.length >= 1 },
  ];
  const done = checks.filter((c) => c.done).length;
  return { pct: Math.round((done / checks.length) * 100), missing: checks.filter((c) => !c.done) };
}

export function ProfileEditor({ profile }: { profile: Profile }) {
  const router = useRouter();
  const [draft, setDraft] = useState<ProfileDraft>(() => draftFromProfile(profile));
  const [analysis, setAnalysis] = useState<ResumeAnalysis | null>(profile.ai_profile ?? null);
  const [justAnalyzed, setJustAnalyzed] = useState(false);
  const [analyzingResume, setAnalyzingResume] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [active, setActive] = useState(SECTIONS[0]!.id);

  const set = (patch: Partial<ProfileDraft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setDirty(true);
    setFeedback(null);
  };

  const { pct, missing } = computeStrength(draft, profile.resume_path, analysis);

  // Highlight the section currently in view.
  useEffect(() => {
    const els = SECTIONS.map((s) => document.getElementById(s.id)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: "-76px 0px -55% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  const jump = (id: string) => {
    setActive(id);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById(id)?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  };

  const discard = () => {
    setDraft(draftFromProfile(profile));
    setDirty(false);
    setFeedback(null);
  };

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const handleDeleteAccount = async () => {
    setDeleting(true);
    try {
      const res = await fetch("/api/profile", { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete account");
      toast.success("Your account and data have been permanently deleted.");
      window.location.href = "/";
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete account");
      setDeleting(false);
    }
  };

  const save = async () => {
    if (!draft.full_name.trim()) {
      const msg = "Please add your full name before saving.";
      setFeedback({ kind: "error", text: msg });
      toast.error(msg);
      jump("about");
      return;
    }
    if (!draft.preferred_categories.length) {
      const msg = "Select at least one category to show in your portal.";
      setFeedback({ kind: "error", text: msg });
      toast.error(msg);
      jump("categories");
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const r = await saveProfile(draft);
      if (Array.isArray(r.gaps)) {
        setDraft((d) => ({ ...d, gaps: r.gaps }));
      }
      const msg = `Saved. ${r.matches} matches recalculated.`;
      toast.success(msg);
      setDirty(false);
      setFeedback({ kind: "success", text: msg });
      router.refresh();
    } catch (e) {
      const msg = (e as Error).message || "Could not save profile. Please try again.";
      setFeedback({ kind: "error", text: msg });
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[272px_minmax(0,1fr)]">
      {/* Desktop left rail */}
      <aside className="hidden lg:block">
        <div className="sticky top-[80px] grid gap-4">
          <div className="rounded-[22px] bg-surface p-5 shadow-[var(--shadow)] ring-1 ring-border">
            <div className="flex items-baseline justify-between">
              <p className="text-sm font-semibold tracking-tight">Profile strength</p>
              <p className="font-mono text-sm tabular-nums text-accent-ink">{pct}%</p>
            </div>
            <div
              role="progressbar"
              aria-label="Profile strength"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
              className="mt-3 h-2 overflow-hidden rounded-full bg-surface-2"
            >
              <motion.div
                className="h-full rounded-full bg-gradient-to-r from-accent/70 to-accent"
                initial={false}
                animate={{ width: `${pct}%` }}
                transition={{ type: "spring", stiffness: 120, damping: 22 }}
              />
            </div>
            {missing.length ? (
              <ul className="mt-4 grid gap-1.5">
                {missing.slice(0, 4).map((m) => (
                  <li key={m.label}>
                    <button
                      type="button"
                      onClick={() => jump(m.section)}
                      className="flex w-full items-center gap-2 rounded-lg py-0.5 text-left text-[13px] text-fg-muted transition-colors hover:text-fg"
                    >
                      <Circle size={14} className="shrink-0 text-fg-subtle" aria-hidden="true" /> {m.label}
                    </button>
                  </li>
                ))}
                {missing.length > 4 && <li className="pl-5 text-xs text-fg-subtle">+{missing.length - 4} more</li>}
              </ul>
            ) : (
              <p className="mt-4 flex items-center gap-2 text-[13px] text-accent-ink">
                <CheckCircle size={15} weight="fill" aria-hidden="true" /> Complete. Your matches are as sharp as they get.
              </p>
            )}
          </div>

          <nav aria-label="Profile sections" className="rounded-[22px] bg-surface p-2 shadow-[var(--shadow)] ring-1 ring-border">
            {SECTIONS.map((s) => {
              const on = active === s.id;
              const I = s.icon;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => jump(s.id)}
                  aria-current={on ? "location" : undefined}
                  className={cn(
                    "relative flex h-10 w-full items-center gap-3 rounded-xl px-3 text-sm transition-colors",
                    on ? "font-medium text-fg" : "text-fg-muted hover:text-fg",
                  )}
                >
                  {on && (
                    <motion.span
                      layoutId="profile-nav"
                      transition={{ type: "spring", stiffness: 380, damping: 32 }}
                      className="absolute inset-0 rounded-xl bg-surface-2 ring-1 ring-border"
                    />
                  )}
                  <I size={17} className="relative" aria-hidden="true" />
                  <span className="relative">{s.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </aside>

      {/* Sections column */}
      <div className="grid min-w-0 gap-5 max-lg:grid-cols-[minmax(0,1fr)]">
        {/* Mobile/tablet strength summary */}
        <div className="rounded-[22px] bg-surface p-4 shadow-[var(--shadow)] ring-1 ring-border lg:hidden">
          <div className="flex items-baseline justify-between">
            <p className="text-sm font-semibold tracking-tight">Profile strength</p>
            <p className="font-mono text-sm tabular-nums text-accent-ink">{pct}%</p>
          </div>
          <div
            role="progressbar"
            aria-label="Profile strength"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            className="mt-2.5 h-2 overflow-hidden rounded-full bg-surface-2"
          >
            <div className="h-full rounded-full bg-gradient-to-r from-accent/70 to-accent transition-[width] duration-500" style={{ width: `${pct}%` }} />
          </div>
          {missing[0] ? (
            <button
              type="button"
              onClick={() => jump(missing[0]!.section)}
              className="-mb-2 mt-1 min-h-10 py-2 text-left text-xs font-medium text-fg-muted underline-offset-4 hover:text-fg hover:underline"
            >
              Next: {missing[0]!.label} ({missing.length} remaining)
            </button>
          ) : (
            <p className="mt-2.5 flex items-center gap-1.5 text-xs font-medium text-accent-ink">
              <CheckCircle size={14} weight="fill" aria-hidden="true" /> Profile complete
            </p>
          )}
        </div>

        {/* Mobile/tablet in-flow section navigation: natural-width pills prevent label truncation and stay out of the way while scrolling */}
        <nav
          aria-label="Profile sections"
          className="flex flex-wrap items-center gap-1 rounded-2xl bg-surface p-1.5 shadow-[var(--shadow)] ring-1 ring-border lg:hidden"
        >
          {SECTIONS.map((s) => {
            const on = active === s.id;
            const I = s.icon;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => jump(s.id)}
                aria-current={on ? "location" : undefined}
                className={cn(
                  "inline-flex h-10 flex-auto items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-medium whitespace-nowrap transition-colors",
                  on ? "bg-fg text-bg shadow-xs" : "text-fg-muted hover:bg-surface-2 hover:text-fg",
                )}
              >
                <I size={14} className="shrink-0" aria-hidden="true" />
                <span>{s.short}</span>
              </button>
            );
          })}
        </nav>

        <Section id="resume" icon={FileText} title="Resume" sub="Upload a new version to refresh your skills. Fields you typed are kept.">
          {profile.resume_path && (
            <p className="mb-4 flex items-center gap-2 text-sm text-fg-muted">
              <FileText size={16} aria-hidden="true" /> Current file:{" "}
              <span className="truncate font-mono text-xs">{profile.resume_path.split("/").pop()}</span>
            </p>
          )}
          <ResumeUploader
            goals={draft.goals}
            resultKind={justAnalyzed ? (isNotResumeAnalysis(analysis) ? "warning" : "success") : null}
            onAnalyzingChange={(busy) => setAnalyzingResume(busy)}
            onAnalyzed={(a) => {
              setAnalysis(a);
              setJustAnalyzed(true);
              if (!isNotResumeAnalysis(a)) {
                setDraft((d) => mergeAnalysis(d, a));
                setDirty(true);
                setFeedback(null);
                toast.success("CV analyzed successfully! Review your updated fields and save.");
              } else {
                toast.error(a.headline || NOT_A_RESUME_HEADLINE);
              }
            }}
          />
          {!analyzingResume && justAnalyzed && analysis ? (
            <div className="mt-4">
              <ResumeAnalysisSummary analysis={analysis} compact />
            </div>
          ) : null}
        </Section>

        <Section id="about" icon={UserCircle} title="About you" sub="Your level, education and where you are. Used to rank and localise listings.">
          <AboutSection draft={draft} set={set} />
        </Section>

        <Section id="skills" icon={ListChecks} title="Skills, interests and goals" sub="The biggest factor in your match scores.">
          <SkillsSection draft={draft} set={set} />
        </Section>

        <div className="grid gap-5 2xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <Section id="categories" icon={SquaresFour} title="Portal categories" sub="Only the categories you select here are visible and accessible in your portal.">
            <CategoriesSection draft={draft} set={set} recommended={analysis?.suggested_categories} />
          </Section>
          <Section id="notifications" icon={Bell} title="Notifications">
            <label className="flex cursor-pointer items-center justify-between gap-4">
              <span>
                <span className="block text-sm font-medium">Email me about new strong matches</span>
                <span className="text-xs text-fg-muted">One daily digest of new 70+ matches, plus a reminder 3 days before a saved listing closes.</span>
              </span>
              <Switch checked={draft.email_notifications} onChange={(v) => set({ email_notifications: v })} />
            </label>
          </Section>
        </div>

        {/* Danger Zone: Account Deletion */}
        <section aria-labelledby="danger-zone-title" className="rounded-[22px] border border-danger/30 bg-danger/5 p-5 shadow-[var(--shadow)] md:p-7">
          <div className="flex items-start gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-danger/15 text-danger">
              <Trash size={18} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 id="danger-zone-title" className="font-semibold tracking-tight text-danger">Danger Zone: Delete Account</h2>
              <p className="mt-0.5 text-[13px] text-fg-muted">
                Permanently delete your profile, uploaded resume data, saved opportunities, and user account.
              </p>

              {!confirmDelete ? (
                <div className="mt-4">
                  <Button
                    type="button"
                    variant="outline"
                    className="border-danger/40 text-danger hover:bg-danger/10 hover:text-danger"
                    onClick={() => setConfirmDelete(true)}
                  >
                    Delete Account
                  </Button>
                </div>
              ) : (
                <div className="mt-4 rounded-xl border border-danger/40 bg-surface p-4">
                  <p className="text-sm font-semibold text-danger">Are you absolutely sure?</p>
                  <p className="mt-1 text-xs text-fg-muted">
                    This action is permanent and cannot be undone. All your profile information, match evaluations, saved
                    items, and storage documents will be permanently erased.
                  </p>
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      className="bg-danger text-white hover:bg-danger/90 max-sm:h-auto max-sm:min-h-11 max-sm:w-full max-sm:whitespace-normal max-sm:py-2 max-sm:text-center"
                      onClick={handleDeleteAccount}
                      loading={deleting}
                    >
                      Yes, permanently delete my account
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => setConfirmDelete(false)}
                      disabled={deleting}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Action bar: floats sticky only when there are unsaved changes, saving, or feedback so idle scrolling stays unobstructed */}
        <div
          className={cn(
            "flex flex-wrap items-center justify-between gap-3 rounded-[20px] bg-surface/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 ring-1 ring-border backdrop-blur-xl sm:px-5",
            dirty || saving || feedback
              ? "sticky bottom-3 z-20 shadow-[0_18px_40px_-18px_oklch(0.2_0.02_260/0.35)]"
              : "shadow-[var(--shadow)]",
          )}
        >
          <div aria-live="polite" className="flex min-w-0 items-center gap-2 text-sm">
            <span
              aria-hidden="true"
              className={cn(
                "size-2 shrink-0 rounded-full",
                feedback?.kind === "error" ? "bg-danger" : dirty ? "bg-warn" : "bg-accent",
              )}
            />
            <span
              className={cn(
                "truncate",
                feedback?.kind === "error"
                  ? "text-danger"
                  : feedback?.kind === "success"
                    ? "text-accent-ink"
                    : "text-fg-muted",
              )}
            >
              {feedback ? feedback.text : dirty ? "You have unsaved changes" : "All changes saved"}
            </span>
          </div>
          <div className="ml-auto flex items-center gap-2">
            {dirty && (
              <Button variant="ghost" size="md" onClick={discard} disabled={saving}>
                Discard
              </Button>
            )}
            <Button onClick={save} loading={saving} disabled={!dirty}>
              Save and rematch
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Section({
  id,
  icon: I,
  title,
  sub,
  children,
}: {
  id: string;
  icon: Icon;
  title: string;
  sub?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      className="scroll-mt-[80px] rounded-[22px] bg-surface p-5 shadow-[var(--shadow)] ring-1 ring-border md:p-7"
    >
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-ink">
          <I size={18} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 className="font-semibold tracking-tight">{title}</h2>
          {sub && <p className="mt-0.5 text-[13px] text-fg-muted">{sub}</p>}
        </div>
      </div>
      <div className="mt-6 max-lg:[&_input]:text-base max-lg:[&_textarea]:text-base">{children}</div>
    </section>
  );
}
