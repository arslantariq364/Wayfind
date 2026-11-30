"use client";

import {
  ArrowClockwise,
  ArrowsInSimple,
  ArrowsOutSimple,
  ArrowSquareOut,
  ArrowUp,
  Check,
  Compass,
  Copy,
  Stop,
  Trash,
  X,
} from "@phosphor-icons/react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { CategoryIcon } from "@/components/category-icon";
import { CATEGORY_META } from "@/lib/categories";
import { useDialog } from "@/lib/use-dialog";
import { cn } from "@/lib/utils";
import type { CardOpportunity } from "./opportunity-card";

export type ChatEntry = {
  id: string;
  role: "user" | "assistant";
  content: string;
  hidden?: boolean;
};

const GENERAL_PROMPTS = [
  "Which opportunities match my profile best right now?",
  "What skill gaps should I focus on closing next?",
  "Give me a 2-week plan to strengthen my profile",
];

const OPPORTUNITY_PROMPTS = [
  "What are my biggest gaps for this?",
  "Draft a tailored pitch or application note",
  "Give me a step-by-step prep plan",
];

const EASE_OUT_EXPO = [0.22, 1, 0.36, 1] as const;

// ---------------------------------------------------------------------------
// Native-feel CSS-clamped panel sizing:
// - Mobile (< 640px): full-bleed sheet handled purely in CSS (`inset-0 sm:...`).
// - Desktop (>= 640px): dimensions are clamped natively by CSS `min(var(--aw), calc(100vw - 24px))`
//   and `min(var(--ah), calc(100dvh - 24px))`, so resizing the browser or viewing on a short
//   screen adapts smoothly at native frame rate with ZERO JS lag or bounce.
// - Width/height CSS transition is ONLY enabled briefly when clicking the Expand/Compact button.
// ---------------------------------------------------------------------------
type Size = { w: number; h: number };
type ResizeMode = "corner" | "left" | "top";

const SIZE_KEY = "wf-assistant-size";
const DEFAULT_SIZE: Size = { w: 416, h: 620 };
const MIN_SIZE: Size = { w: 340, h: 360 };
const GAP = 12;

function clampToViewport(s: Size): Size {
  if (typeof window === "undefined") return s;
  const maxW = Math.max(280, window.innerWidth - GAP * 2);
  const maxH = Math.max(280, window.innerHeight - GAP * 2);
  return {
    w: Math.round(Math.min(Math.max(s.w, Math.min(MIN_SIZE.w, maxW)), maxW)),
    h: Math.round(Math.min(Math.max(s.h, Math.min(MIN_SIZE.h, maxH)), maxH)),
  };
}

function readInitialSize(): Size {
  if (typeof window === "undefined") return DEFAULT_SIZE;
  try {
    const raw = JSON.parse(localStorage.getItem(SIZE_KEY) ?? "null") as Partial<Size> | null;
    if (raw && typeof raw.w === "number" && typeof raw.h === "number") {
      return clampToViewport({ w: raw.w, h: raw.h });
    }
  } catch {}
  return clampToViewport(DEFAULT_SIZE);
}

function usePanelSize() {
  const panelRef = useRef<HTMLElement>(null);
  const toggleTimerRef = useRef<number | null>(null);
  const [size, setSize] = useState<Size>(() => readInitialSize());
  const [animatingToggle, setAnimatingToggle] = useState(false);

  useEffect(() => {
    return () => {
      if (toggleTimerRef.current !== null) window.clearTimeout(toggleTimerRef.current);
    };
  }, []);

  const commit = useCallback((next: Size, animate = false) => {
    const clamped = clampToViewport(next);
    if (animate) {
      if (toggleTimerRef.current !== null) window.clearTimeout(toggleTimerRef.current);
      setAnimatingToggle(true);
      toggleTimerRef.current = window.setTimeout(() => {
        setAnimatingToggle(false);
        toggleTimerRef.current = null;
      }, 240);
    }
    setSize(clamped);
    try {
      localStorage.setItem(SIZE_KEY, JSON.stringify(clamped));
    } catch {}
  }, []);

  const startResize = useCallback(
    (mode: ResizeMode) => (e: React.PointerEvent<HTMLDivElement>) => {
      const el = panelRef.current;
      if (e.button !== 0 || !el || window.innerWidth < 640) return;
      e.preventDefault();
      setAnimatingToggle(false);
      const handle = e.currentTarget;
      handle.setPointerCapture(e.pointerId);
      const rect = el.getBoundingClientRect();
      const startX = e.clientX;
      const startY = e.clientY;
      const startW = rect.width;
      const startH = rect.height;
      let latest: Size = { w: Math.round(startW), h: Math.round(startH) };
      let rafId = 0;

      const cursor = mode === "left" ? "ew-resize" : mode === "top" ? "ns-resize" : "nwse-resize";
      document.body.style.cursor = cursor;
      document.body.style.userSelect = "none";

      const paint = () => {
        rafId = 0;
        el.style.setProperty("--aw", `${latest.w}px`);
        el.style.setProperty("--ah", `${latest.h}px`);
      };

      const onMove = (ev: PointerEvent) => {
        const w = mode === "top" ? startW : startW + (startX - ev.clientX);
        const h = mode === "left" ? startH : startH + (startY - ev.clientY);
        latest = clampToViewport({ w, h });
        if (!rafId) rafId = window.requestAnimationFrame(paint);
      };

      const onEnd = () => {
        if (rafId) window.cancelAnimationFrame(rafId);
        handle.removeEventListener("pointermove", onMove);
        handle.removeEventListener("pointerup", onEnd);
        handle.removeEventListener("pointercancel", onEnd);
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
        commit(latest, false);
      };

      handle.addEventListener("pointermove", onMove);
      handle.addEventListener("pointerup", onEnd);
      handle.addEventListener("pointercancel", onEnd);
    },
    [commit],
  );

  const onGripKey = useCallback(
    (e: React.KeyboardEvent) => {
      const step = e.shiftKey ? 120 : 40;
      const patch: Record<string, Partial<Size>> = {
        ArrowLeft: { w: size.w + step },
        ArrowRight: { w: size.w - step },
        ArrowUp: { h: size.h + step },
        ArrowDown: { h: size.h - step },
      };
      if (!patch[e.key]) return;
      e.preventDefault();
      commit({ ...size, ...patch[e.key] }, true);
    },
    [commit, size],
  );

  const isExpanded = size.w > DEFAULT_SIZE.w + 80;

  const toggle = useCallback(() => {
    if (typeof window === "undefined") return;
    if (isExpanded) {
      commit(DEFAULT_SIZE, true);
    } else {
      commit({ w: Math.min(760, window.innerWidth - GAP * 2), h: window.innerHeight - GAP * 2 }, true);
    }
  }, [commit, isExpanded]);

  const reset = useCallback(() => commit(DEFAULT_SIZE, true), [commit]);

  return { panelRef, size, animatingToggle, isExpanded, startResize, onGripKey, toggle, reset };
}

/**
 * On phones the on-screen keyboard shrinks only the visual viewport (iOS, and
 * Chrome by default), so mirror it into CSS vars to keep the composer visible.
 */
function useVisualViewportVars(ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const vv = window.visualViewport;
    const el = ref.current;
    if (!vv || !el) return;
    const sync = () => {
      if (window.innerWidth >= 640) {
        el.style.removeProperty("--vv-h");
        el.style.removeProperty("--vv-top");
        return;
      }
      el.style.setProperty("--vv-h", `${Math.round(vv.height)}px`);
      el.style.setProperty("--vv-top", `${Math.round(vv.offsetTop)}px`);
    };
    sync();
    vv.addEventListener("resize", sync);
    vv.addEventListener("scroll", sync);
    return () => {
      vv.removeEventListener("resize", sync);
      vv.removeEventListener("scroll", sync);
    };
  }, [ref]);
}

/** Clean, XSS-safe Markdown renderer aligned with Wayfind typography tokens. */
function FormattedMessage({ content, streaming }: { content: string; streaming?: boolean }) {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;

  const renderInline = (text: string, keyPrefix: string): React.ReactNode[] => {
    const parts: React.ReactNode[] = [];
    const re = /(\[[^\]]+\]\(https?:\/\/[^)\s]+\)|\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
    let last = 0;
    let match: RegExpExecArray | null;
    let idx = 0;
    while ((match = re.exec(text)) !== null) {
      if (match.index > last) parts.push(text.slice(last, match.index));
      const token = match[0];
      if (token.startsWith("[")) {
        const linkMatch = token.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
        if (linkMatch) {
          parts.push(
            <a
              key={`${keyPrefix}-a-${idx++}`}
              href={linkMatch[2]}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-accent-ink underline decoration-accent/40 underline-offset-2 transition-colors hover:decoration-accent"
            >
              {linkMatch[1]}
            </a>,
          );
        } else {
          parts.push(token);
        }
      } else if (token.startsWith("**") && token.endsWith("**")) {
        parts.push(
          <strong key={`${keyPrefix}-b-${idx++}`} className="font-semibold text-fg">
            {token.slice(2, -2)}
          </strong>,
        );
      } else if (token.startsWith("`") && token.endsWith("`")) {
        parts.push(
          <code
            key={`${keyPrefix}-c-${idx++}`}
            className="rounded-md bg-surface-2 px-1.5 py-0.5 font-mono text-[12px] font-medium text-fg ring-1 ring-border/70"
          >
            {token.slice(1, -1)}
          </code>,
        );
      } else if (token.startsWith("*") && token.endsWith("*")) {
        parts.push(
          <em key={`${keyPrefix}-i-${idx++}`} className="italic text-fg">
            {token.slice(1, -1)}
          </em>,
        );
      }
      last = match.index + token.length;
    }
    if (last < text.length) parts.push(text.slice(last));
    return parts;
  };

  while (i < lines.length) {
    const line = lines[i]!.trim();
    if (!line) {
      i++;
      continue;
    }

    const headingMatch = line.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      const headingRaw = headingMatch[1]!;
      const isGreen = /\b(strength|strengths|pros?|readiness)\b/i.test(headingRaw);
      const isRed = /\b(weakness|weaknesses|gaps?|cons?|missing)\b/i.test(headingRaw);
      const isRec = /\b(recommendation|recommendations|action|next steps?)\b/i.test(headingRaw);

      const colorClass = isGreen
        ? "text-emerald-600 dark:text-emerald-400 font-bold"
        : isRed
          ? "text-rose-600 dark:text-rose-400 font-bold"
          : isRec
            ? "text-accent-ink font-bold"
            : "text-fg font-semibold";

      blocks.push(
        <h4 key={`h-${i}`} className={cn("mt-3 text-[14px] tracking-tight first:mt-0", colorClass)}>
          {renderInline(headingRaw, `h-${i}`)}
        </h4>,
      );
      i++;
      continue;
    }

    if (/^[-*•]\s+/.test(line)) {
      const items: string[] = [];
      const start = i;
      while (i < lines.length && /^[-*•]\s+/.test(lines[i]!.trim())) {
        items.push(lines[i]!.trim().replace(/^[-*•]\s+/, ""));
        i++;
      }
      blocks.push(
        <ul
          key={`ul-${start}`}
          className="my-1 list-disc space-y-1.5 pl-4 text-[13.5px] leading-[1.6] text-fg-muted marker:text-accent"
        >
          {items.map((item, j) => (
            <li key={j}>{renderInline(item, `ul-${start}-${j}`)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    if (/^\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      const start = i;
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i]!.trim())) {
        items.push(lines[i]!.trim().replace(/^\d+[.)]\s+/, ""));
        i++;
      }
      blocks.push(
        <ol
          key={`ol-${start}`}
          className="my-1 list-decimal space-y-1.5 pl-4 text-[13.5px] leading-[1.6] text-fg-muted marker:font-mono marker:text-[11px] marker:font-medium marker:text-accent-ink"
        >
          {items.map((item, j) => (
            <li key={j}>{renderInline(item, `ol-${start}-${j}`)}</li>
          ))}
        </ol>,
      );
      continue;
    }

    const isStandaloneBold = /^\*\*[^*]+\*\*:?$/.test(line);
    blocks.push(
      <p
        key={`p-${i}`}
        className={cn(
          "text-[13.5px] leading-[1.6]",
          isStandaloneBold ? "mt-2 font-semibold text-fg first:mt-0" : "text-fg-muted",
        )}
      >
        {renderInline(line, `p-${i}`)}
      </p>,
    );
    i++;
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
      {blocks}
      {streaming && (
        <span
          className="mt-0.5 inline-block h-3.5 w-[2px] animate-pulse rounded-full bg-accent"
          aria-hidden="true"
        />
      )}
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={copied ? "Copied response" : "Copy response"}
      className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] max-lg:h-10 max-lg:text-xs text-fg-subtle opacity-80 transition-colors hover:bg-surface-2 hover:text-fg hover:opacity-100 focus-visible:opacity-100 sm:opacity-0 sm:group-hover/msg:opacity-100"
    >
      {copied ? <Check size={12} className="text-accent-ink" /> : <Copy size={12} />}
      <span>{copied ? "Copied" : "Copy"}</span>
    </button>
  );
}

type ChatbotPanelProps = {
  open: boolean;
  onClose: () => void;
  firstName: string;
  plan: "free" | "pro";
  insightsUsed: number;
  insightsLimit: number;
  opportunity: CardOpportunity | null;
  onClearOpportunity: () => void;
  messages: ChatEntry[];
  loading: boolean;
  streamingId: string | null;
  error: string | null;
  onSend: (text: string) => void;
  onStop: () => void;
  onRetry: () => void;
  onReset: () => void;
};

/**
 * Inner window mounted only while open so initial saved dimensions are read
 * synchronously on frame 1 (zero post-mount jump, zero hydration mismatch).
 */
function ChatbotWindow({
  onClose,
  firstName,
  opportunity,
  onClearOpportunity,
  messages,
  loading,
  streamingId,
  error,
  onSend,
  onStop,
  onRetry,
  onReset,
}: Omit<ChatbotPanelProps, "open">) {
  const headingId = useId();
  const reduced = useReducedMotion();
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const pinnedBottomRef = useRef(true);
  const rootRef = useRef<HTMLDivElement>(null);
  useVisualViewportVars(rootRef);

  const {
    panelRef,
    size: panelSize,
    animatingToggle,
    isExpanded,
    startResize,
    onGripKey,
    toggle: toggleSize,
    reset: resetSize,
  } = usePanelSize();

  useDialog({
    open: true,
    onClose,
    containerRef: panelRef,
    initialFocusRef: textareaRef,
    lockScroll: true,
    trapFocus: true,
    restoreFocus: true,
  });

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    pinnedBottomRef.current = distFromBottom < 80;
  };

  const visibleMessages = messages.filter((m) => !m.hidden);
  const lastContentLen = visibleMessages[visibleMessages.length - 1]?.content.length ?? 0;

  useEffect(() => {
    if (!pinnedBottomRef.current) return;
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [visibleMessages.length, lastContentLen, loading]);

  useEffect(() => {
    pinnedBottomRef.current = true;
  }, [opportunity?.id]);

  const submit = () => {
    const trimmed = input.trim();
    if (!trimmed || loading) return;
    pinnedBottomRef.current = true;
    setInput("");
    if (textareaRef.current) textareaRef.current.style.height = "auto";
    onSend(trimmed);
  };

  const prompts = opportunity ? OPPORTUNITY_PROMPTS : GENERAL_PROMPTS;
  const showThinking = loading && !streamingId;

  return (
    <div
      ref={rootRef}
      className="fixed inset-x-0 top-[var(--vv-top,0px)] z-50 h-[var(--vv-h,100dvh)] sm:inset-0 sm:top-0 sm:h-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby={headingId}
    >
      <motion.div
        className="absolute inset-0 bg-black/25 backdrop-blur-[2px] dark:bg-black/50"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={reduced ? { duration: 0 } : { duration: 0.2, ease: "easeOut" }}
        onClick={onClose}
      />

      <motion.aside
        ref={panelRef}
        tabIndex={-1}
        initial={reduced ? { opacity: 0 } : { opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        exit={reduced ? { opacity: 0 } : { opacity: 0, y: 10 }}
        transition={reduced ? { duration: 0.08 } : { duration: 0.22, ease: EASE_OUT_EXPO }}
        style={
          {
            "--aw": `${panelSize.w}px`,
            "--ah": `${panelSize.h}px`,
          } as React.CSSProperties
        }
        className={cn(
          "absolute inset-0 flex flex-col overflow-hidden bg-surface text-fg outline-none",
          "sm:inset-auto sm:bottom-3 sm:right-3 sm:h-[min(var(--ah,620px),calc(100dvh-24px))] sm:w-[min(var(--aw,416px),calc(100vw-24px))] sm:rounded-[22px] sm:border sm:border-border sm:shadow-[0_24px_64px_-18px_oklch(0.15_0.02_260/0.28)] dark:sm:shadow-[0_24px_64px_-18px_rgba(0,0,0,0.75)]",
          animatingToggle && "sm:transition-[width,height] sm:duration-200 sm:ease-[cubic-bezier(0.22,1,0.36,1)]",
        )}
      >
        {/* Native-feeling edge & corner resize handles on desktop (hidden on phones) */}
        <div
          aria-hidden="true"
          onPointerDown={startResize("left")}
          className="absolute inset-y-4 left-0 z-20 hidden w-1.5 cursor-ew-resize touch-none transition-colors hover:bg-accent/25 sm:block"
        />
        <div
          aria-hidden="true"
          onPointerDown={startResize("top")}
          className="absolute inset-x-4 top-0 z-20 hidden h-1.5 cursor-ns-resize touch-none transition-colors hover:bg-accent/25 sm:block"
        />
        <div
          role="slider"
          aria-label="Resize assistant window (arrow keys change width and height)"
          aria-valuemin={MIN_SIZE.w}
          aria-valuenow={panelSize.w}
          aria-valuetext={`${panelSize.w} by ${panelSize.h} pixels`}
          tabIndex={0}
          title="Drag corner or edges to resize · double-click to reset"
          onPointerDown={startResize("corner")}
          onKeyDown={onGripKey}
          onDoubleClick={resetSize}
          className="group absolute left-0 top-0 z-30 hidden size-5 cursor-nwse-resize touch-none items-center justify-center rounded-tl-[22px] focus-visible:outline-2 focus-visible:outline-accent sm:flex"
        >
          <span
            aria-hidden="true"
            className="size-1.5 rounded-full bg-border-strong opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
          />
        </div>

        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/80 px-4 py-3 max-lg:pt-[max(0.75rem,env(safe-area-inset-top))]">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-ink">
              <Compass size={17} weight="duotone" aria-hidden="true" />
            </span>
            <div className="min-w-0 leading-tight">
              <h2 id={headingId} className="truncate text-[14px] font-semibold tracking-tight text-fg">
                Wayfind Assistant
              </h2>
              <p className="mt-0.5 truncate text-[11px] text-fg-subtle max-lg:text-xs">
                {opportunity ? "Opportunity fit" : "Career assistant"}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {visibleMessages.length > 0 && (
              <button
                type="button"
                onClick={onReset}
                disabled={loading}
                title="Clear conversation"
                aria-label="Clear conversation"
                className="grid size-8 place-items-center rounded-lg text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg disabled:opacity-40 max-lg:size-11"
              >
                <Trash size={15} />
              </button>
            )}
            <button
              type="button"
              onClick={toggleSize}
              title={isExpanded ? "Compact size" : "Expand"}
              aria-label={isExpanded ? "Back to compact size" : "Expand assistant window"}
              className="hidden size-8 place-items-center rounded-lg text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg max-lg:size-11 sm:grid"
            >
              {isExpanded ? <ArrowsInSimple size={15} /> : <ArrowsOutSimple size={15} />}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Wayfind Assistant"
              className="grid size-8 place-items-center rounded-lg text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg max-lg:size-11"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Context strip */}
        {opportunity ? (
          <div className="shrink-0 border-b border-border/70 bg-bg-subtle/60 px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              {typeof opportunity.score === "number" && (
                <span
                  className={cn(
                    "shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums",
                    opportunity.score >= 70
                      ? "bg-accent-soft text-accent-ink"
                      : "bg-surface-2 text-fg-muted",
                  )}
                >
                  {opportunity.score}%
                </span>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded-md bg-accent-soft/75 px-1.5 py-0.5 text-[10px] font-semibold text-accent-ink">
                    <CategoryIcon category={opportunity.category} className="size-2.5" weight="bold" />
                    {CATEGORY_META[opportunity.category].label}
                  </span>
                  {opportunity.organization && (
                    <span className="truncate text-[11px] text-fg-subtle">{opportunity.organization}</span>
                  )}
                </div>
                <p className="mt-0.5 truncate text-[12.5px] font-semibold leading-tight text-fg">
                  {opportunity.title}
                </p>
              </div>
              <a
                href={opportunity.url}
                target="_blank"
                rel="noopener noreferrer"
                title="Open original listing"
                aria-label="Open original listing in new tab"
                className="grid size-7 shrink-0 place-items-center rounded-lg text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg max-lg:size-10"
              >
                <ArrowSquareOut size={14} />
              </a>
              <button
                type="button"
                onClick={onClearOpportunity}
                title="Switch to general chat"
                aria-label="Switch to general chat"
                className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-border bg-surface px-2 text-[11px] max-lg:h-10 max-lg:px-3 max-lg:text-xs font-medium text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
              >
                <span>General</span>
                <X size={10} aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : (
          <div className="shrink-0 border-b border-border/60 bg-bg-subtle/50 px-4 py-1.5">
            <p className="truncate text-[11px] text-fg-muted max-lg:text-xs">
              Personalized to your profile, skills &amp; active portal categories
            </p>
          </div>
        )}

        {/* Conversation log (safe on short viewports: uses my-auto instead of rigid min-h-full centering) */}
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          role="log"
          aria-live="polite"
          aria-relevant="additions text"
          aria-label={opportunity ? `Analysis chat for ${opportunity.title}` : "General assistant chat"}
          className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-3.5"
        >
          {visibleMessages.length === 0 && !loading ? (
            <div className="my-auto py-2">
              <h3 className="text-[15px] font-semibold tracking-tight text-fg">
                {opportunity ? "Opportunity fit check" : `Hi ${firstName}, how can I help?`}
              </h3>
              <p className="mt-1 text-[13px] leading-relaxed text-fg-muted">
                {opportunity
                  ? "Ask how your profile compares, what gaps to close, or how to tailor your application."
                  : "Ask about your matches, skill gaps, or next steps. Use “Ask AI” on any listing for tailored advice."}
              </p>
              <div className="mt-4 grid gap-2">
                {prompts.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => onSend(p)}
                    className="rounded-xl border border-border bg-bg-subtle/60 px-3.5 py-2.5 text-left text-[13px] max-lg:min-h-11 max-lg:text-sm font-medium text-fg transition-colors hover:border-border-strong hover:bg-surface-2"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-3.5">
              {visibleMessages.map((m) => (
                <motion.div
                  key={m.id}
                  initial={reduced ? false : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                  className={cn(
                    "group/msg flex flex-col",
                    m.role === "user" ? "items-end" : "items-start",
                  )}
                >
                  {m.role === "user" ? (
                    <div className="max-w-[84%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-fg px-3.5 py-2.5 text-[13.5px] leading-relaxed text-bg [overflow-wrap:anywhere]">
                      {m.content}
                    </div>
                  ) : (
                    <div className="w-full min-w-0 max-w-[96%] [overflow-wrap:anywhere]">
                      <div className="rounded-2xl rounded-tl-md border border-border/80 bg-bg-subtle/60 px-3.5 py-3">
                        <FormattedMessage content={m.content} streaming={streamingId === m.id} />
                      </div>
                      {streamingId !== m.id && m.content && (
                        <div className="mt-1 flex items-center pl-0.5">
                          <CopyButton text={m.content} />
                        </div>
                      )}
                    </div>
                  )}
                </motion.div>
              ))}

              {showThinking && (
                <div
                  role="status"
                  aria-live="polite"
                  className="inline-flex w-fit items-center gap-2 rounded-2xl rounded-tl-md border border-border/80 bg-bg-subtle/60 px-3.5 py-2.5 text-[13px] text-fg-muted"
                >
                  <span className="relative flex size-2.5" aria-hidden="true">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-75" />
                    <span className="relative inline-flex size-2.5 rounded-full bg-accent" />
                  </span>
                  <span>{opportunity ? "Analyzing your fit…" : "Thinking…"}</span>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-danger/25 bg-danger/10 px-3.5 py-2.5 text-[12.5px] text-danger"
                >
                  <span>{error}</span>
                  <button
                    type="button"
                    onClick={onRetry}
                    className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg bg-danger/15 px-2.5 font-medium transition-colors hover:bg-danger/25"
                  >
                    <ArrowClockwise size={12} aria-hidden="true" /> Retry
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Composer */}
        <div className="shrink-0 border-t border-border/80 bg-surface px-3.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5">
          {visibleMessages.length > 0 && !loading && (
            <div className="mb-2 flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none]">
              {prompts.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => onSend(p)}
                  className="shrink-0 rounded-full border border-border bg-bg-subtle px-2.5 py-1 text-[11.5px] max-lg:py-2 max-lg:text-xs font-medium text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
                >
                  {p}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-end gap-2 rounded-2xl border border-border bg-bg-subtle px-3 py-1.5 transition-[border-color,box-shadow] focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/20">
            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              aria-label={opportunity ? `Message assistant about ${opportunity.title}` : "Message Wayfind Assistant"}
              onChange={(e) => {
                setInput(e.target.value);
                e.target.style.height = "auto";
                e.target.style.height = `${Math.min(e.target.scrollHeight, 104)}px`;
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  submit();
                }
              }}
              placeholder={opportunity ? "Ask about your fit, gaps, or next steps…" : "Ask Wayfind Assistant…"}
              className="max-h-[104px] min-w-0 flex-1 resize-none border-0 bg-transparent py-1.5 text-[13.5px] max-lg:text-base leading-relaxed text-fg outline-none placeholder:text-fg-subtle focus-visible:outline-none"
            />
            {loading ? (
              <button
                type="button"
                onClick={onStop}
                aria-label="Stop generating"
                title="Stop"
                className="grid size-8 shrink-0 place-items-center rounded-xl bg-fg text-bg transition-opacity hover:opacity-90 active:scale-95 max-lg:size-10"
              >
                <Stop size={13} weight="fill" />
              </button>
            ) : (
              <button
                type="button"
                onClick={submit}
                disabled={!input.trim()}
                aria-label="Send message"
                className="grid size-8 shrink-0 place-items-center rounded-xl bg-fg text-bg transition-opacity hover:opacity-90 active:scale-95 disabled:opacity-30 max-lg:size-10"
              >
                <ArrowUp size={14} weight="bold" />
              </button>
            )}
          </div>
        </div>
      </motion.aside>
    </div>
  );
}

export function ChatbotPanel(props: ChatbotPanelProps) {
  return (
    <AnimatePresence>
      {props.open && <ChatbotWindow {...props} />}
    </AnimatePresence>
  );
}
