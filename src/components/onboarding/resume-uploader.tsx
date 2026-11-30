"use client";

import {
  ArrowsClockwise,
  Check,
  CheckCircle,
  FileArrowUp,
  FileText,
  MagnifyingGlass,
  UploadSimple,
  WarningCircle,
} from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import type { ResumeAnalysis } from "@/lib/types";
import { cn } from "@/lib/utils";

const ACCEPT = ".pdf,.doc,.docx";
const ALLOWED_EXTENSIONS = new Set(["pdf", "doc", "docx"]);
const MAX = 10 * 1024 * 1024;

type Stage = "idle" | "reading" | "done" | "error";

const ANALYSIS_STEPS = [
  { label: "Verifying CV document", detail: "Checking that the file is a valid CV" },
  { label: "Extracting skills & interests", detail: "Reading projects, roles & coursework" },
  { label: "Calculating education & years", detail: "Detecting university, year & experience" },
  { label: "Predicting project goal", detail: "Prefilling your onboarding profile" },
] as const;

function getExtension(fileName: string): string {
  const dotIdx = fileName.lastIndexOf(".");
  if (dotIdx <= 0 || dotIdx === fileName.length - 1) return "";
  return fileName.slice(dotIdx + 1).toLowerCase();
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

export function ResumeUploader({
  goals,
  onAnalyzed,
  onAnalyzingChange,
  resultKind,
  initialFileName,
  isAnalyzed,
}: {
  goals?: string;
  onAnalyzed: (a: ResumeAnalysis, meta?: { fileName: string; fileSize: number }) => void;
  onAnalyzingChange?: (analyzing: boolean) => void;
  resultKind?: "success" | "warning" | null;
  initialFileName?: string | null;
  isAnalyzed?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState<Stage>(() => (isAnalyzed ? "done" : "idle"));
  const [fileMeta, setFileMeta] = useState<{ name: string; size: number | null } | null>(() =>
    initialFileName ? { name: initialFileName, size: null } : null,
  );
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const [activeStep, setActiveStep] = useState(0);
  const [progress, setProgress] = useState(0);
  const [finishing, setFinishing] = useState(false);

  // Smooth multi-stage animation timeline while the CV is being analyzed.
  useEffect(() => {
    if (stage !== "reading") return;

    const stepTimers = [
      window.setTimeout(() => {
        setActiveStep(1);
        setProgress(38);
      }, 1100),
      window.setTimeout(() => {
        setActiveStep(2);
        setProgress(64);
      }, 2600),
      window.setTimeout(() => {
        setActiveStep(3);
        setProgress(82);
      }, 4400),
    ];

    const creepInterval = window.setInterval(() => {
      setProgress((prev) => (prev < 93 ? Math.min(93, prev + 1.5) : prev));
    }, 650);

    return () => {
      stepTimers.forEach((t) => window.clearTimeout(t));
      window.clearInterval(creepInterval);
    };
  }, [stage]);

  const handle = async (f: File) => {
    setError(null);
    const ext = getExtension(f.name);
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      setError("Only PDF (.pdf) and Word (.doc, .docx) files are supported.");
      setStage("error");
      return;
    }
    if (f.size === 0) {
      setError("That file is empty.");
      setStage("error");
      return;
    }
    if (f.size > MAX) {
      setError("That file is over the 10 MB size limit.");
      setStage("error");
      return;
    }

    setFileMeta({ name: f.name, size: f.size });
    setActiveStep(0);
    setProgress(14);
    setFinishing(false);
    setStage("reading");
    onAnalyzingChange?.(true);

    const formData = new FormData();
    formData.append("file", f);
    if (goals?.trim()) formData.append("goals", goals.trim());

    try {
      const res = await fetch("/api/resume/analyze", {
        method: "POST",
        body: formData,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error ?? "Could not analyze this resume. Please try again.");
        setStage("error");
        onAnalyzingChange?.(false);
        return;
      }

      // Briefly complete all steps to 100% so the progress animation finishes smoothly.
      setFinishing(true);
      setActiveStep(ANALYSIS_STEPS.length);
      setProgress(100);
      await new Promise((resolve) => window.setTimeout(resolve, 260));

      setStage("done");
      onAnalyzingChange?.(false);
      onAnalyzed(json.analysis as ResumeAnalysis, { fileName: f.name, fileSize: f.size });
    } catch {
      setError("Network error while analyzing your resume. Check your connection and try again.");
      setStage("error");
      onAnalyzingChange?.(false);
    }
  };

  const busy = stage === "reading";
  const isWarning = stage === "done" && resultKind === "warning";

  const onDragOver = (e: React.DragEvent) => {
    if (busy) return;
    e.preventDefault();
    setDrag(true);
  };
  const onDragLeave = () => setDrag(false);
  const onDrop = (e: React.DragEvent) => {
    if (busy) return;
    e.preventDefault();
    setDrag(false);
    const f = e.dataTransfer.files[0];
    if (f) handle(f);
  };

  return (
    <div className="grid gap-3">
      <AnimatePresence mode="wait">
        {stage === "reading" ? (
          <motion.div
            key="reading"
            role="status"
            aria-busy="true"
            aria-live="polite"
            initial={{ opacity: 0, y: 8, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.99 }}
            transition={{ type: "spring", stiffness: 260, damping: 26 }}
            className="relative overflow-hidden rounded-[1.75rem] border border-accent/35 bg-surface px-5 py-8 shadow-[var(--shadow)] sm:px-8 sm:py-10"
          >
            {/* Subtle ambient glow */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 -top-24 mx-auto h-48 w-96 rounded-full bg-accent/15 blur-3xl"
            />

            <div className="relative flex flex-col items-center text-center">
              {/* Animated Document Scanner */}
              <div className="relative mb-6 flex items-center justify-center">
                <motion.div
                  aria-hidden="true"
                  className="absolute size-28 rounded-full bg-accent/15 blur-xl"
                  animate={{ scale: [0.92, 1.12, 0.92], opacity: [0.45, 0.85, 0.45] }}
                  transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
                />

                {/* Miniature CV sheet with scanning beam */}
                <div className="relative h-24 w-[76px] overflow-hidden rounded-2xl border border-accent/35 bg-surface p-2.5 shadow-md">
                  <div className="flex items-center gap-1.5">
                    <span className="size-3 rounded-full bg-accent/25" />
                    <span className="h-1.5 flex-1 rounded-full bg-fg/20" />
                  </div>
                  <div className="mt-2.5 grid gap-1.5">
                    <span className="h-1.5 w-full rounded-full bg-border-strong/75" />
                    <span className="h-1.5 w-4/5 rounded-full bg-border-strong/60" />
                    <span className="h-1.5 w-11/12 rounded-full bg-border-strong/60" />
                  </div>
                  <div className="mt-2.5 flex gap-1">
                    <span className="h-2.5 w-5 rounded-full bg-accent/25" />
                    <span className="h-2.5 w-6 rounded-full bg-accent/20" />
                  </div>

                  {/* Animated laser scan beam */}
                  <motion.div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 h-8 bg-gradient-to-b from-transparent via-accent/30 to-transparent"
                    animate={{ y: ["-40%", "230%", "-40%"] }}
                    transition={{ duration: 2.1, repeat: Infinity, ease: "easeInOut" }}
                  >
                    <div className="absolute inset-x-0 top-1/2 h-[2px] -translate-y-1/2 bg-accent shadow-[0_0_10px_2px_var(--accent)]" />
                  </motion.div>
                </div>

                {/* Floating document inspection badge */}
                <motion.span
                  aria-hidden="true"
                  animate={{ rotate: [0, 8, -8, 0], scale: [1, 1.08, 1] }}
                  transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
                  className="absolute -right-2 -top-2 grid size-8 place-items-center rounded-xl bg-accent text-accent-fg shadow-sm"
                >
                  <MagnifyingGlass size={15} weight="bold" />
                </motion.span>
              </div>

              {/* Heading + File Pill */}
              <div className="flex items-center gap-2">
                <span className="relative flex size-2.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-75" />
                  <span className="relative inline-flex size-2.5 rounded-full bg-accent" />
                </span>
                <p className="text-base font-semibold tracking-tight text-fg sm:text-lg">
                  {finishing ? "Finalizing extracted details…" : "Analyzing your CV…"}
                </p>
              </div>

              {fileMeta && (
                <div className="mt-2.5 inline-flex max-w-full items-center gap-2 rounded-full border border-border bg-bg-subtle px-3 py-1 text-xs text-fg-muted">
                  <FileText size={14} weight="duotone" className="shrink-0 text-accent-ink" aria-hidden="true" />
                  <span className="truncate font-medium text-fg">{fileMeta.name}</span>
                  {fileMeta.size !== null && (
                    <span className="shrink-0 text-fg-subtle">· {formatFileSize(fileMeta.size)}</span>
                  )}
                </div>
              )}

              {/* Animated progress bar */}
              <div className="mt-6 w-full max-w-lg">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-medium text-fg-muted">
                    {finishing
                      ? "Analysis complete"
                      : ANALYSIS_STEPS[Math.min(activeStep, ANALYSIS_STEPS.length - 1)]?.detail}
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-accent-ink">
                    {Math.round(progress)}%
                  </span>
                </div>
                <div className="relative h-2 overflow-hidden rounded-full bg-surface-2">
                  <motion.div
                    className="relative h-full overflow-hidden rounded-full bg-gradient-to-r from-accent/80 to-accent"
                    initial={{ width: "8%" }}
                    animate={{ width: `${progress}%` }}
                    transition={{ duration: 0.45, ease: "easeOut" }}
                  >
                    <motion.span
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-r from-transparent via-white/35 to-transparent"
                      animate={{ x: ["-100%", "150%"] }}
                      transition={{ duration: 1.35, repeat: Infinity, ease: "linear" }}
                    />
                  </motion.div>
                </div>
              </div>

              {/* Multi-step live checklist */}
              <div className="mt-6 grid w-full max-w-lg gap-2 sm:grid-cols-2">
                {ANALYSIS_STEPS.map((stepItem, i) => {
                  const done = finishing || i < activeStep;
                  const current = !finishing && i === activeStep;
                  return (
                    <div
                      key={stepItem.label}
                      className={cn(
                        "flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-all duration-300",
                        done
                          ? "border-accent/25 bg-accent-soft/40"
                          : current
                            ? "border-accent/45 bg-surface shadow-xs"
                            : "border-border/75 bg-bg-subtle/50 opacity-55",
                      )}
                    >
                      <span className="grid size-5 shrink-0 place-items-center">
                        {done ? (
                          <motion.span
                            initial={{ scale: 0.5, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            transition={{ type: "spring", stiffness: 420, damping: 22 }}
                            className="grid size-5 place-items-center rounded-full bg-accent text-accent-fg"
                          >
                            <Check size={11} weight="bold" aria-hidden="true" />
                          </motion.span>
                        ) : current ? (
                          <span className="relative flex size-2.5">
                            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-75" />
                            <span className="relative inline-flex size-2.5 rounded-full bg-accent" />
                          </span>
                        ) : (
                          <span className="size-2 rounded-full bg-border-strong" />
                        )}
                      </span>
                      <span
                        className={cn(
                          "truncate text-xs font-medium",
                          done || current ? "text-fg" : "text-fg-muted",
                        )}
                      >
                        {stepItem.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </motion.div>
        ) : stage === "done" ? (
          <motion.div
            key="done"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ type: "spring", stiffness: 280, damping: 26 }}
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
            onDrop={onDrop}
            className={cn(
              "flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 transition-colors sm:px-5 sm:py-4",
              drag
                ? "border-accent bg-accent-soft/50"
                : isWarning
                  ? "border-warn/40 bg-warn/8"
                  : "border-border bg-surface shadow-[var(--shadow)]",
            )}
          >
            <div className="flex min-w-0 items-center gap-3">
              <span
                className={cn(
                  "grid size-10 shrink-0 place-items-center rounded-xl",
                  isWarning ? "bg-warn/20 text-fg" : "bg-accent-soft text-accent-ink",
                )}
              >
                {isWarning ? (
                  <WarningCircle size={20} weight="fill" aria-hidden="true" />
                ) : (
                  <CheckCircle size={20} weight="fill" aria-hidden="true" />
                )}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate text-sm font-semibold text-fg">
                    {fileMeta?.name ?? "Uploaded resume"}
                  </p>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[11px] font-medium",
                      isWarning
                        ? "bg-warn/20 text-fg"
                        : "bg-accent-soft text-accent-ink",
                    )}
                  >
                    {isWarning ? "Needs another file" : "CV analyzed"}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-fg-muted">
                  {fileMeta?.size ? `${formatFileSize(fileMeta.size)} · ` : ""}
                  <span className="sm:hidden">Tap replace to upload another CV</span>
                  <span className="hidden sm:inline">Drop a new file here or click replace anytime</span>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-border-strong bg-surface-2/80 px-3.5 text-xs font-medium text-fg transition-colors hover:border-accent/50 hover:bg-accent-soft/50 hover:text-accent-ink"
            >
              <ArrowsClockwise size={14} weight="bold" aria-hidden="true" />
              Upload different CV
            </button>
          </motion.div>
        ) : (
          <motion.button
            key="idle"
            type="button"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22 }}
            onClick={() => inputRef.current?.click()}
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
            onDrop={onDrop}
            className={cn(
              "group relative flex min-h-[260px] w-full flex-col items-center justify-center gap-4 overflow-hidden rounded-[1.75rem] border-[1.5px] border-dashed px-5 py-10 text-center shadow-[var(--shadow)] transition-all duration-300 sm:min-h-[290px] sm:px-8 sm:py-12",
              drag
                ? "scale-[1.01] border-accent bg-accent-soft/55"
                : stage === "error"
                  ? "border-danger/45 bg-surface hover:border-danger/70"
                  : "border-border-strong bg-surface hover:border-accent/65 hover:bg-accent-soft/20",
            )}
          >
            {/* Soft hover/drag radial glow */}
            <div
              aria-hidden="true"
              className={cn(
                "pointer-events-none absolute -top-24 size-64 rounded-full bg-accent/15 blur-3xl transition-opacity duration-500",
                drag ? "opacity-100" : "opacity-0 group-hover:opacity-80",
              )}
            />

            <div className="relative">
              <span
                className={cn(
                  "grid size-16 place-items-center rounded-2xl border transition-all duration-300 group-hover:-translate-y-0.5",
                  drag
                    ? "border-accent/40 bg-accent text-accent-fg shadow-md"
                    : stage === "error"
                      ? "border-danger/25 bg-danger/10 text-danger"
                      : "border-border bg-surface-2 text-fg-muted group-hover:border-accent/30 group-hover:bg-accent-soft group-hover:text-accent-ink",
                )}
              >
                {stage === "error" ? (
                  <WarningCircle size={28} weight="duotone" aria-hidden="true" />
                ) : (
                  <FileArrowUp size={28} weight="duotone" aria-hidden="true" />
                )}
              </span>
            </div>

            <div className="relative max-w-md">
              <p className="text-base font-semibold tracking-tight text-fg sm:hidden">
                {drag ? "Release to analyze your CV" : "Tap to choose your CV or resume"}
              </p>
              <p className="hidden text-base font-semibold tracking-tight text-fg sm:block">
                {drag ? "Release to analyze your CV" : "Drop your CV or resume here, or click to browse"}
              </p>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-fg-muted">
                Wayfind extracts your skills, interests, goal, education, university, location, and experience.
              </p>
            </div>

            <span className="relative inline-flex h-10 items-center gap-2 rounded-full bg-fg px-5 text-xs font-medium text-bg shadow-xs transition-transform duration-200 group-hover:scale-[1.02]">
              <UploadSimple size={14} weight="bold" aria-hidden="true" />
              Choose CV file
            </span>

            <div className="relative mt-1 flex flex-wrap items-center justify-center gap-1.5 text-[11.5px] text-fg-subtle">
              <span className="rounded-md border border-border bg-bg-subtle px-2 py-0.5 font-mono font-medium">
                PDF
              </span>
              <span className="rounded-md border border-border bg-bg-subtle px-2 py-0.5 font-mono font-medium">
                DOC
              </span>
              <span className="rounded-md border border-border bg-bg-subtle px-2 py-0.5 font-mono font-medium">
                DOCX
              </span>
              <span className="px-1">·</span>
              <span>Up to 10 MB</span>
            </div>
          </motion.button>
        )}
      </AnimatePresence>

      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        aria-label="Choose a resume file (.pdf, .doc, or .docx, up to 10 MB)"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handle(f);
          e.target.value = "";
        }}
      />

      {error && (
        <motion.p
          role="alert"
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-center gap-2 rounded-xl border border-danger/30 bg-danger/8 px-3.5 py-2.5 text-[13px] text-danger"
        >
          <WarningCircle size={16} weight="fill" className="shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </motion.p>
      )}
    </div>
  );
}
