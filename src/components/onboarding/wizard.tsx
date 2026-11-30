"use client";

import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  FileArrowUp,
  PencilSimpleLine,
  ShieldCheck,
} from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AvatarPicker } from "@/components/avatar-picker";
import { Button } from "@/components/ui/button";
import { isNotResumeAnalysis, NOT_A_RESUME_HEADLINE, type Profile, type ResumeAnalysis } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  AboutSection,
  CategoriesSection,
  SkillsSection,
  draftFromProfile,
  mergeAnalysis,
  saveProfile,
  type ProfileDraft,
} from "./profile-sections";
import { ResumeAnalysisSummary } from "./resume-analysis-card";
import { ResumeUploader } from "./resume-uploader";

type Step = "method" | "upload" | "about" | "skills" | "categories";
const FLOW: Step[] = ["method", "about", "skills", "categories"];

const STEP_LABELS: Record<Step, string> = {
  method: "Get started",
  upload: "Upload CV",
  about: "About you",
  skills: "Skills & goals",
  categories: "Categories",
};

/**
 * One readable type scale for the onboarding form steps, matching the landing page's body sizes
 * (15-17px): labels 15 semibold, inputs 16, chips 15, helper text 14, small counters 13.
 * Scoped to the .onb-type class so the same components in the dashboard profile editor keep their compact sizing.
 */
const FORM_TYPE = "onb-type"; // see globals.css

const TITLES: Record<Step, { title: string; sub: string }> = {
  method: {
    title: "Start with your CV",
    sub: "Upload your resume and Wayfind fills in your profile for you.",
  },
  upload: {
    title: "Upload your resume",
    sub: "Upload your CV to extract your skills, interests, goal, education, and experience. You can edit everything next.",
  },
  about: {
    title: "About you",
    sub: "Check what we filled in and add anything missing.",
  },
  skills: {
    title: "Skills, interests and goals",
    sub: "This is the main signal we use to rank opportunities.",
  },
  categories: {
    title: "What should we show in your portal?",
    sub: "Only the categories you select will be visible and accessible in your portal. You can change this anytime in Profile.",
  },
};

export function OnboardingWizard({ profile }: { profile: Profile | null }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("method");
  const [dir, setDir] = useState(1);
  const [draft, setDraft] = useState<ProfileDraft>(() => draftFromProfile(profile));
  const [analysis, setAnalysis] = useState<ResumeAnalysis | null>(profile?.ai_profile ?? null);
  const [uploadAnalyzed, setUploadAnalyzed] = useState(false);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [analyzingUpload, setAnalyzingUpload] = useState(false);
  const [stepError, setStepError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Restore draft from sessionStorage if previewing while logged out
  useEffect(() => {
    if (!profile && typeof window !== "undefined") {
      try {
        const saved = sessionStorage.getItem("wayfind_onboarding_draft");
        if (saved) {
          const parsed = JSON.parse(saved);
          setDraft((prev) => ({ ...prev, ...parsed }));
        }
      } catch {}
    }
  }, [profile]);

  const set = (patch: Partial<ProfileDraft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setStepError(null);
  };
  const go = (s: Step, d = 1) => {
    setStepError(null);
    setDir(d);
    setStep(s);
  };

  const idx = step === "upload" ? 0 : FLOW.indexOf(step);
  const stepNumber = idx + 1;
  const totalSteps = FLOW.length;
  const firstName = (profile?.full_name ?? "").trim().split(/\s+/)[0] || "";

  const next = () => {
    if (step === "about" && !draft.full_name.trim()) {
      const msg = "Add your full name to continue.";
      setStepError(msg);
      toast.error(msg);
      return;
    }
    if (step === "skills" && draft.skills.length + draft.interests.length === 0) {
      const msg = "Add at least one skill or interest so we can match you.";
      setStepError(msg);
      toast.error(msg);
      return;
    }
    go(FLOW[idx + 1]!);
  };
  const back = () => go(step === "upload" ? "method" : FLOW[idx - 1]!, -1);

  const finish = async () => {
    if (!draft.preferred_categories.length) {
      const msg = "Pick at least one category to follow.";
      setStepError(msg);
      toast.error(msg);
      return;
    }
    if (!profile) {
      try {
        sessionStorage.setItem("wayfind_onboarding_draft", JSON.stringify(draft));
      } catch {}
      toast.info("Create a free account or sign in to save your profile!");
      router.push("/signup?next=/onboarding");
      return;
    }
    setSaving(true);
    setStepError(null);
    let done = false;
    try {
      const r = await saveProfile(draft);
      done = true;
      toast.success(r.matches ? `Found ${r.matches} matches for you` : "Profile saved");
      router.replace("/dashboard");
      router.refresh();
    } catch (e) {
      const msg = (e as Error).message || "Could not save your profile. Please try again.";
      setStepError(msg);
      toast.error(msg);
    } finally {
      if (!done) setSaving(false);
    }
  };

  const isNotResume = isNotResumeAnalysis(analysis);

  return (
    <div className={cn("mx-auto flex w-full flex-1 flex-col", step === "method" ? "max-w-[1040px]" : "max-w-[1160px]")}>
      {/* Labeled 4-step HCI Stepper (Visibility of System Status) */}
      <div className="mb-6 rounded-2xl border border-border bg-surface/90 px-4 py-3.5 shadow-xs sm:mb-6 sm:px-5 sm:py-3.5">
        <div className="mb-3 flex items-center justify-between gap-2 text-[13px] sm:hidden">
          <p className="font-semibold text-fg">
            Step {stepNumber} of {totalSteps} · <span className="font-medium text-fg-muted">{STEP_LABELS[step]}</span>
          </p>
          <span className="rounded-full bg-accent-soft px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-accent-ink">
            {Math.round((stepNumber / totalSteps) * 100)}%
          </span>
        </div>

        {/* Desktop named steps (completed steps are clickable to jump back) */}
        <ol className="mb-3 hidden grid-cols-4 gap-2 sm:grid" aria-label="Onboarding steps">
          {FLOW.map((s, i) => {
            const label = s === "method" && step === "upload" ? "Upload CV" : STEP_LABELS[s];
            const completed = i < idx;
            const current = i === idx;
            return (
              <li
                key={s}
                aria-current={current ? "step" : undefined}
                className="flex items-center gap-2.5"
              >
                {completed ? (
                  <button
                    type="button"
                    disabled={saving || analyzingUpload}
                    onClick={() => go(s, -1)}
                    className="group flex min-w-0 items-center gap-2.5 rounded-lg text-left transition-colors hover:text-fg max-lg:min-h-9"
                  >
                    <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent font-mono text-[11px] font-semibold text-accent-fg transition-transform group-hover:scale-105">
                      <Check size={12} weight="bold" aria-hidden="true" />
                    </span>
                    <span className="truncate text-[13px] font-medium text-fg-muted underline-offset-4 group-hover:text-fg group-hover:underline">
                      {label}
                    </span>
                  </button>
                ) : (
                  <>
                    <span
                      className={cn(
                        "grid size-6 shrink-0 place-items-center rounded-full font-mono text-[11px] font-semibold transition-colors",
                        current
                          ? "bg-accent-soft text-accent-ink ring-2 ring-accent/45"
                          : "bg-surface-2 text-fg-subtle ring-1 ring-border",
                      )}
                    >
                      {i + 1}
                    </span>
                    <span
                      className={cn(
                        "truncate text-[13px] transition-colors",
                        current ? "font-semibold text-fg" : "text-fg-subtle",
                      )}
                    >
                      {label}
                    </span>
                  </>
                )}
              </li>
            );
          })}
        </ol>

        {/* Animated progress segments */}
        <div
          role="progressbar"
          aria-label="Onboarding progress"
          aria-valuemin={1}
          aria-valuemax={totalSteps}
          aria-valuenow={stepNumber}
          aria-valuetext={`Step ${stepNumber} of ${totalSteps}: ${STEP_LABELS[step]}`}
          className="flex items-center gap-2"
        >
          {FLOW.map((s, i) => (
            <div key={s} className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
              <motion.div
                className="h-full rounded-full bg-accent"
                initial={false}
                animate={{ width: i <= idx ? "100%" : "0%" }}
                transition={{ type: "spring", stiffness: 130, damping: 22 }}
              />
            </div>
          ))}
        </div>
      </div>

      <AnimatePresence mode="wait" custom={dir}>
        <motion.div
          key={step}
          className={step === "method" ? undefined : "flex flex-1 flex-col"}
          custom={dir}
          initial={{ opacity: 0, x: dir * 18 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: dir * -18 }}
          transition={{ type: "spring", stiffness: 230, damping: 28 }}
        >
          {/* Step heading: centred above the box */}
          <div className="text-center">
            {step === "method" && (
              <div className="mx-auto mb-4 inline-flex items-center gap-1.5 rounded-full border border-accent/25 bg-accent-soft/65 px-3 py-1 text-xs font-medium text-accent-ink [@media(max-height:960px)]:hidden">
                <Clock size={13} weight="duotone" aria-hidden="true" />
                <span>{firstName ? `Welcome, ${firstName} · ` : ""}Under 2 minutes</span>
              </div>
            )}
            <h1 className={cn("text-balance font-medium leading-[1.06] tracking-[-0.035em] text-fg", step === "method" ? "text-[30px] sm:text-[40px] xl:text-[46px]" : "text-[28px] sm:text-[36px] xl:text-[clamp(2.25rem,5dvh,3.25rem)]")}>
              {TITLES[step].title.split(" ").slice(0, -1).join(" ")}{" "}
              <span className="font-serif text-[1.1em] font-normal italic leading-none tracking-[-0.02em] text-[oklch(0.66_0.17_152)] dark:text-[oklch(0.85_0.15_152)]">
                {TITLES[step].title.split(" ").slice(-1)}
              </span>
            </h1>
            <p className={cn("mx-auto max-w-xl leading-relaxed text-fg-muted", step === "method" ? "mt-3 text-[16px]" : "mt-2 text-[15px]")}>{TITLES[step].sub}</p>
          </div>

          <div className={cn(step === "method" ? "mt-7 sm:mt-8" : "mt-5 sm:mt-6", step === "about" && "lg:flex lg:flex-1 lg:flex-col lg:justify-center lg:pb-4")}>
            {step === "method" && <UploadHero onUpload={() => go("upload")} onManual={() => go("about")} />}

            {step === "upload" && (
              <div className="grid gap-5">
                <ResumeUploader
                  goals={draft.goals}
                  isAnalyzed={uploadAnalyzed}
                  initialFileName={uploadedFileName}
                  resultKind={uploadAnalyzed ? (isNotResume ? "warning" : "success") : null}
                  onAnalyzingChange={(busy) => setAnalyzingUpload(busy)}
                  onAnalyzed={(a, meta) => {
                    setAnalysis(a);
                    setUploadAnalyzed(true);
                    if (meta?.fileName) setUploadedFileName(meta.fileName);
                    if (!isNotResumeAnalysis(a)) {
                      setDraft((d) => mergeAnalysis(d, a));
                      toast.success("CV analyzed successfully! Review the extracted details below.");
                    } else {
                      toast.error(a.headline || NOT_A_RESUME_HEADLINE);
                    }
                  }}
                />

                {!analyzingUpload && uploadAnalyzed && analysis && (
                  <ResumeAnalysisSummary analysis={analysis} />
                )}

                {!analyzingUpload && !uploadAnalyzed && (
                  <button
                    type="button"
                    onClick={() => go("about")}
                    className="min-h-11 justify-self-center rounded-xl px-3 text-sm font-medium text-fg-muted transition-colors hover:text-fg"
                  >
                    Skip and enter details manually
                  </button>
                )}
              </div>
            )}

            {step === "about" && (
              <AboutSection
                draft={draft}
                set={set}
                resetCategoriesOnTypeChange
                avatarSlot={
                  profile ? (
                    <div className="grid gap-2">
                      <span className="text-[15px] font-semibold">Profile picture</span>
                      <AvatarPicker dense userId={profile.id} avatarUrl={profile.avatar_url} preset={profile.avatar_preset} />
                    </div>
                  ) : null
                }
              />
            )}
            {step === "skills" && (
              <div className={FORM_TYPE}>
                <SkillsSection draft={draft} set={set} />
              </div>
            )}
            {step === "categories" && (
              <div className={FORM_TYPE}>
                <CategoriesSection draft={draft} set={set} recommended={analysis?.suggested_categories} />
              </div>
            )}

            {stepError && (
              <p role="alert" className="mt-5 rounded-xl border border-danger/30 bg-danger/8 px-3.5 py-2.5 text-[13px] text-danger">
                {stepError}
              </p>
            )}
          </div>
        </motion.div>
      </AnimatePresence>

      {step !== "method" && (
        <div className="sticky bottom-0 z-10 -mx-2 mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border bg-bg/90 max-lg:bg-bg/95 px-2 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 backdrop-blur-md [@media(max-height:520px)]:static lg:mt-auto lg:pt-5">
          <Button variant="ghost" onClick={back} disabled={saving || analyzingUpload} className="max-lg:h-11">
            <ArrowLeft size={15} /> Back
          </Button>
          {step === "categories" ? (
            <Button onClick={finish} loading={saving} size="lg" className="h-11 max-sm:flex-1">
              {saving ? (
                "Finding your matches…"
              ) : (
                <>
                  <span className="max-[400px]:hidden">Finish and see matches</span>
                  <span className="min-[401px]:hidden">See my matches</span>
                </>
              )}
            </Button>
          ) : step === "upload" ? (
            uploadAnalyzed && !analyzingUpload ? (
              <Button onClick={() => go("about")} size="lg" className="h-11 px-6 max-sm:flex-1 max-sm:px-4">
                {isNotResume ? "Enter details manually" : "Continue to About you"} <ArrowRight size={15} />
              </Button>
            ) : null
          ) : (
            <Button onClick={next} className="max-lg:h-11 max-lg:px-6">
              Continue <ArrowRight size={15} />
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

/** Step 1: the CV is the one obvious thing to do; entering details by hand is a quiet alternative. */
function UploadHero({ onUpload, onManual }: { onUpload: () => void; onManual: () => void }) {
  return (
    <div className="mx-auto max-w-[720px]">
      <button
        type="button"
        onClick={onUpload}
        className="group relative block w-full rounded-[2rem] border border-accent/45 bg-gradient-to-b from-accent-soft/60 via-surface to-surface p-6 text-center shadow-[var(--shadow)] transition-all duration-300 ease-out-expo hover:-translate-y-0.5 hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:p-7"
      >
        <span className="mx-auto grid size-16 place-items-center rounded-2xl bg-accent text-accent-fg shadow-sm">
          <FileArrowUp size={30} weight="duotone" aria-hidden="true" />
        </span>
        <span className="mt-4 block text-[24px] font-semibold tracking-tight text-fg sm:text-[26px]">Upload your CV</span>
        <span className="mt-1.5 block text-[15px] text-fg-muted">PDF, DOC or DOCX, up to 10 MB. About 30 seconds.</span>
        <span className="mt-5 inline-flex h-12 items-center justify-center gap-2 rounded-full bg-accent px-8 text-[15.5px] font-semibold text-accent-fg shadow-[0_14px_28px_-14px_var(--accent)] transition-[filter] group-hover:brightness-105">
          Upload my CV
          <ArrowRight size={16} weight="bold" aria-hidden="true" className="transition-transform duration-200 group-hover:translate-x-0.5" />
        </span>
        <span className="mt-4 flex items-start justify-center gap-1.5 text-[13px] text-fg-muted sm:items-center">
          <ShieldCheck size={15} weight="duotone" className="mt-0.5 shrink-0 text-accent-ink sm:mt-0 dark:text-accent" aria-hidden="true" />
          Read in memory, never stored. You can edit everything before saving.
        </span>
      </button>

      <div className="my-4 flex items-center gap-4 text-[12px] uppercase tracking-[0.12em] text-fg-muted" aria-hidden="true">
        <span className="h-px flex-1 bg-border" />
        or
        <span className="h-px flex-1 bg-border" />
      </div>
      <button
        type="button"
        onClick={onManual}
        className="group flex w-full items-center gap-4 rounded-2xl border border-border-strong bg-surface p-4 text-left shadow-xs transition-all duration-200 hover:border-accent/55 hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:p-4"
      >
        <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-surface-2 text-fg ring-1 ring-border transition-colors group-hover:bg-accent-soft group-hover:text-accent-ink">
          <PencilSimpleLine size={22} aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[16px] font-semibold text-fg">No CV? Fill it in myself</span>
          <span className="mt-0.5 block text-[13.5px] text-fg-muted">Takes about 2 minutes. No file needed.</span>
        </span>
        <ArrowRight size={18} weight="bold" aria-hidden="true" className="shrink-0 text-fg-muted transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-fg" />
      </button>
    </div>
  );
}
