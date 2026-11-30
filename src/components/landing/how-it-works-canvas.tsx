"use client";

// "How it works" as an interactive canvas.
// - Desktop (md+, at least 600px tall, motion allowed): a framed canvas fitted to the viewport. A
//   camera pans and zooms across four connected step cards, each playing a short animation.
//   With the cursor over the box, the mouse wheel moves through the steps; with the cursor
//   anywhere else (or once the first/last step is reached) the page scrolls, smoothly.
// - Phones: a self-playing carousel with story-style progress tabs; each step's demo replays when
//   its card comes to the front, then it glides to the next (stops as soon as you swipe or tap).
// - Tablets, short windows and reduced motion: a grid; each preview plays once in view (or shows
//   its finished state under reduced motion).

import {
  ArrowDown,
  ArrowRight,
  BellRinging,
  BookmarkSimple,
  CaretDown,
  CaretLeft,
  CaretRight,
  CaretUp,
  Check,
  CloudArrowUp,
  FileText,
  MapPin,
  Sparkle,
} from "@phosphor-icons/react";
import { AnimatePresence, animate, motion, useInView, useMotionValue, useSpring } from "motion/react";
import Link from "next/link";
import { memo, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { GitHubBrandIcon, GoogleBrandIcon } from "@/components/auth/oauth-buttons";
import { Reveal } from "@/components/landing/reveal";
import { scrollToSection } from "@/components/landing/smooth-scroll";
import { CONTAINER } from "@/components/landing/section-heading";
import { cn } from "@/lib/utils";
import { useReducedMotionSafe } from "@/lib/use-reduced-motion-safe";

type Step = { tab: string; title: string; caption: string; note: string };

const STEPS: Step[] = [
  {
    tab: "Sign up",
    title: "Create your account",
    caption: "Email, Google or GitHub. It takes under a minute, and Wayfind is free for students.",
    note: "No card, no trial",
  },
  {
    tab: "Resume",
    title: "Add your resume",
    caption: "Upload a PDF or Word file and Wayfind fills in your skills, education and level. No resume? Answer five quick questions instead.",
    note: "Read in memory, never stored",
  },
  {
    tab: "Match",
    title: "See what fits first",
    caption: "Every listing gets a 0–100 score from your skills, categories, location and deadline. Senior roles stay out of a student’s way.",
    note: "Re-scored every morning",
  },
  {
    tab: "Alerts",
    title: "Hear about it in time",
    caption: "Sources sync once a day. When something new scores 70 or more for you, it lands in your notifications before the deadline.",
    note: "Only matches worth your time",
  },
];

const N = STEPS.length;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => 1 - Math.pow(1 - clamp(t), 3);
const EASE = [0.16, 1, 0.3, 1] as const;

function useMedia(query: string) {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/**
 * A small, centred section title so the canvas gets the focus. Tracked uppercase text between two
 * fading hairlines and a live dot: the label treatment from Motion Sites' prompts (Mindloop,
 * Bloom), here used as the section's own title.
 */
function SectionTitle() {
  return (
    <Reveal>
      <h2
        id="how-title"
        className="flex items-center justify-center gap-3.5 text-[13px] font-medium uppercase tracking-[0.26em] text-fg-muted sm:gap-5"
      >
        <span aria-hidden="true" className="h-px w-14 bg-gradient-to-r from-transparent to-border-strong sm:w-28" />
        <span className="flex items-center gap-2.5 text-fg">
          <span aria-hidden="true" className="relative flex size-1.5">
            <span className="absolute inset-0 rounded-full bg-accent opacity-60 [animation:wf-ping-ring_2.4s_ease-out_infinite]" />
            <span className="relative size-1.5 rounded-full bg-accent" />
          </span>
          How it works
        </span>
        <span aria-hidden="true" className="h-px w-14 bg-gradient-to-l from-transparent to-border-strong sm:w-28" />
      </h2>
    </Reveal>
  );
}

export function HowItWorksCanvas({ signedIn = false }: { signedIn?: boolean }) {
  const reduced = useReducedMotionSafe();
  // Mouse / trackpad only: touch devices get the simple stacked steps (no wheel to drive the canvas).
  const roomy = useMedia("(min-width: 768px) and (min-height: 600px) and (hover: hover) and (pointer: fine)");
  const interactive = roomy && !reduced;

  return interactive ? (
    // Exactly the visible window height (everything below the nav), so the title and the whole box
    // are framed in view when the section's top sits under the nav: where the rising layer finishes
    // and where a "How it works" link lands. data-snap lets the page settle here when you stop near it.
    <section
      id="how"
      aria-labelledby="how-title"
      data-snap
      className="relative flex h-[calc(100dvh-4rem)] min-h-[536px] flex-col"
    >
      <div className={cn(CONTAINER, "shrink-0 pb-4 pt-8")}>
        <SectionTitle />
      </div>
      <div className="min-h-0 flex-1">
        <CanvasDesktop signedIn={signedIn} />
      </div>
    </section>
  ) : (
    <section id="how" aria-labelledby="how-title" className="relative scroll-mt-16 pt-14 md:pt-24 lg:pt-32">
      <StoryStacked signedIn={signedIn} reduced={reduced} />
    </section>
  );
}

// ---------------------------------------------------------------------------
// Desktop: the interactive canvas
// ---------------------------------------------------------------------------

// World layout, in canvas units. Four step cards zig-zag left to right, joined by wires.
const DOT = 24; // dot-grid pitch, px
const W = 2060;
const H = 800;
const NW = 440;
const NH = 400;
const NODE_X = [40, 560, 1080, 1600];
const NODE_Y = [70, 300, 70, 300];

/** Sticky notes sit just below (top cards) or above (bottom cards) their card. */
const NOTES = [
  { text: "No resume? Answer 5 quick questions", dx: 60, r: -3 },
  { text: "PDF, DOC or DOCX", dx: 250, r: 2.5 },
  { text: "Senior roles never reach students", dx: 60, r: -2.5 },
  { text: "Hackathons near you, too", dx: 250, r: 3 },
].map((n, i) => ({
  ...n,
  x: NODE_X[i] + n.dx,
  y: NODE_Y[i] < 200 ? NODE_Y[i] + NH + 34 : NODE_Y[i] - 92,
}));

// Timeline, as fractions of the whole walk-through.
const INTRO = 0.06;
const STEP = 0.2;
const TRAVEL = 0.06;
const OUTRO = INTRO + N * STEP; // 0.86
const BACK = 0.07;

const easeIO = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const stepStart = (i: number) => INTRO + i * STEP;
const localT = (p: number, i: number) => clamp((p - stepStart(i) - TRAVEL) / (STEP - TRAVEL));

type Cam = { cx: number; cy: number; z: number };

function overview(vw: number, vh: number): Cam {
  return { cx: W / 2, cy: H / 2, z: Math.min(vw / W, vh / H) * 0.96 };
}

function focus(i: number, vw: number, vh: number): Cam {
  const z = Math.min(1.5, (vh * 0.62) / NH, (vw * 0.4) / NW);
  const sx = vw * 0.64;
  const sy = vh * 0.47;
  return {
    cx: NODE_X[i] + NW / 2 - (sx - vw / 2) / z,
    cy: NODE_Y[i] + NH / 2 - (sy - vh / 2) / z,
    z,
  };
}

function mix(a: Cam, b: Cam, t: number): Cam {
  const e = easeIO(clamp(t));
  return { cx: lerp(a.cx, b.cx, e), cy: lerp(a.cy, b.cy, e), z: Math.exp(lerp(Math.log(a.z), Math.log(b.z), e)) };
}

function camAt(p: number, vw: number, vh: number): Cam {
  const ov = overview(vw, vh);
  if (p < INTRO) return ov;
  if (p >= OUTRO) return mix(focus(N - 1, vw, vh), ov, (p - OUTRO) / BACK);
  const i = Math.min(N - 1, Math.floor((p - INTRO) / STEP));
  const from = i === 0 ? ov : focus(i - 1, vw, vh);
  return mix(from, focus(i, vw, vh), (p - stepStart(i)) / TRAVEL);
}

function wirePath(i: number) {
  const x1 = NODE_X[i] + NW;
  const y1 = NODE_Y[i] + 28;
  const x2 = NODE_X[i + 1];
  const y2 = NODE_Y[i + 1] + 28;
  const k = Math.max(70, Math.abs(x2 - x1) * 0.9);
  return `M ${x1} ${y1} C ${x1 + k} ${y1}, ${x2 - k} ${y2}, ${x2} ${y2}`;
}

/**
 * The wheel only drives the canvas while the cursor is over it. Outside the box, and at the first
 * and last step, the wheel falls through to the page, which scrolls smoothly (see SmoothScroll).
 */
function CanvasDesktop({ signedIn }: { signedIn: boolean }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const [p, setP] = useState(0.03);
  const [size, setSize] = useState({ vw: 1200, vh: 560 });
  // "Framed": the whole box is on screen (below the 64px nav). The wheel only drives the steps then;
  // while the box is only partly in view the page scrolls normally and brings it into frame.
  const framedRef = useRef(false);
  const [framed, setFramed] = useState(false);
  const [hot, setHot] = useState(false); // cursor is over the box
  const reducedMotion = useReducedMotionSafe();
  // The animation's own cursor: where the pointer is over the canvas (a spring gives it a soft trail), whether
  // to show it (not over a link or button, which keep the normal pointer), and a nudge that follows the wheel.
  const mx = useMotionValue(-100);
  const my = useMotionValue(-100);
  const sx = useSpring(mx, { stiffness: 700, damping: 42, mass: 0.35 });
  const sy = useSpring(my, { stiffness: 700, damping: 42, mass: 0.35 });
  const nudge = useMotionValue(0);
  const [cursorOn, setCursorOn] = useState(false);
  const onCanvasMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    if (!cursorOn) {
      sx.jump(x);
      sy.jump(y);
    }
    mx.set(x);
    my.set(y);
    setCursorOn(!(e.target as Element).closest("a, button"));
  };
  const target = useRef(0.03);
  const current = useRef(0.03);
  const raf = useRef<number | null>(null);

  useEffect(() => {
    const el = viewRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ vw: e.contentRect.width, vh: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Frame-rate independent easing: each frame closes a share of the remaining gap that depends on
  // elapsed time, so 60Hz and 120Hz screens move the same. TAU is the catch-up time constant:
  // smaller is snappier, larger is more floaty.
  const TAU = 260;
  const last = useRef(0);
  const animateTo = (val: number) => {
    target.current = clamp(val, 0, 1);
    if (raf.current !== null) return;
    last.current = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(48, now - last.current);
      last.current = now;
      const diff = target.current - current.current;
      if (Math.abs(diff) < 0.0008) {
        current.current = target.current;
        setP(target.current);
        raf.current = null;
        return;
      }
      current.current += diff * (1 - Math.exp(-dt / TAU));
      setP(current.current);
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  };

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    // Root shrunk by the nav at the top (and a hair of slack at the bottom); ~fully inside = framed.
    const io = new IntersectionObserver(
      ([e]) => {
        framedRef.current = e.isIntersecting;
        setFramed(e.isIntersecting);
      },
      { rootMargin: "-56px 0px 12px 0px", threshold: 0.99 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // The wheel drives the steps only while the box is framed AND the cursor is over it; anywhere else
  // the page scrolls as usual. It listens in the capture phase on the window, ahead of the page's
  // smooth scroller. At either end the wheel is handed back to the page, and Skip is always there.
  useEffect(() => {
    // Magnet: if the wheel pauses while the camera is between two steps, finish the move to the nearer one,
    // so the box never rests half-way with one card in focus and the next step's text half-faded.
    // (Inside a step the wheel scrubs that step's own animation, which stays exactly where you leave it.)
    let settleTimer: number | undefined;
    const settleSoon = () => {
      window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(() => {
        const cur = target.current;
        if (cur < INTRO || cur >= OUTRO) return;
        const i = Math.floor((cur - INTRO) / STEP);
        const within = cur - stepStart(i);
        if (within >= TRAVEL) return;
        const forward = within >= TRAVEL * 0.5;
        animateTo(forward ? stepStart(i) + TRAVEL + 0.002 : i === 0 ? 0.03 : stepStart(i) - 0.002);
      }, 240);
    };
    const onWheel = (e: WheelEvent) => {
      const inside = e.target instanceof Node && !!boxRef.current?.contains(e.target);
      // Just after the page stops at the frame, the tail of the same scroll gesture is absorbed so the
      // page can't drift off the frame; it feeds the animation if the cursor is over the box.
      const held = performance.now() < ((window as Window & { __wfHoldUntil?: number }).__wfHoldUntil ?? 0);
      if (held) {
        e.preventDefault();
        e.stopPropagation();
        if (!inside) return;
      } else if (!framedRef.current || !inside) {
        return; // box only partly in view, or the cursor is elsewhere: the page scrolls
      }
      if (e.ctrlKey) return; // pinch-zoom
      if (Math.abs(e.deltaY) < Math.abs(e.deltaX) * 0.6) return; // horizontal swipe
      const dir = Math.sign(e.deltaY);
      if (target.current <= 0.045 && dir < 0) return;
      if (target.current >= 0.97 && dir > 0) return;
      e.preventDefault();
      e.stopPropagation(); // the page's smooth scroller never sees it
      // Normalise to pixels (line-based wheels report lines), then cap one event so a hard flick
      // can't leap more than about a step. A mouse notch and a trackpad swipe then feel alike.
      const px = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaMode === 2 ? e.deltaY * 600 : e.deltaY;
      const delta = Math.max(-55, Math.min(55, px));
      animateTo(target.current + delta * 0.00042);
      settleSoon();
      nudge.set(Math.sign(delta) * 7);
      animate(nudge, 0, { duration: 0.45, ease: EASE });
    };
    window.addEventListener("wheel", onWheel, { passive: false, capture: true });
    return () => {
      window.removeEventListener("wheel", onWheel, { capture: true });
      window.clearTimeout(settleTimer);
      if (raf.current !== null) cancelAnimationFrame(raf.current);
    };
  }, [nudge]);

  // Tell the page where the walk-through is (start / mid / end) so its scroller knows when to stop here.
  const atStart = p <= 0.045;
  const atEnd = p >= 0.97;
  useEffect(() => {
    boxRef.current?.closest("section")?.setAttribute("data-how", atStart ? "start" : atEnd ? "end" : "mid");
  }, [atStart, atEnd]);

  const { vw, vh } = size;
  const cam = camAt(p, vw, vh);
  const tx = vw / 2 - cam.cx * cam.z;
  const ty = vh / 2 - cam.cy * cam.z;
  const active = p < INTRO ? 0 : Math.min(N - 1, Math.floor((p - INTRO) / STEP));
  const inStep = p >= INTRO && p < OUTRO;
  const captionOpacity =
    p < INTRO ? 0 : clamp((p - stepStart(active) - TRAVEL * 0.4) / (TRAVEL * 0.6)) * (1 - clamp((p - OUTRO) / 0.03));
  const end = clamp((p - (OUTRO + BACK * 0.6)) / 0.05);
  // The curtain under the step text stays solid for the whole walk-through (only the words come and go),
  // so a neighbouring card never shows through half-faded text while the camera travels.
  const curtain = clamp((p - INTRO * 0.4) / (INTRO * 0.6)) * (1 - clamp((p - OUTRO) / 0.03));
  // Where the previous step's card ends once the camera is on a step (the focused card sits at 64% of the
  // width; the cards are 80 canvas-units apart): the curtain is solid up to there, then fades over 56px, so
  // it hides that card completely but never washes the focused one, at any window size.
  const focusZoom = Math.min(1.5, (vh * 0.62) / NH, (vw * 0.4) / NW);
  const curtainSolid = Math.max(0, vw * 0.64 - (NW / 2 + (NODE_X[1] - NODE_X[0] - NW)) * focusZoom + 12);

  const STEP_TARGETS = [0.12, 0.32, 0.52, 0.72];
  const goTo = (i: number) => animateTo(STEP_TARGETS[clamp(i, 0, N - 1) | 0]);
  const prev = () => (inStep && active > 0 ? goTo(active - 1) : animateTo(0.03));
  const next = () => (p < INTRO ? goTo(0) : active < N - 1 ? goTo(active + 1) : animateTo(0.97));

  // Minimap
  const MM_W = 172;
  const mm = MM_W / W;
  const MM_H = H * mm;
  const vx = clamp((-tx / cam.z) * mm, 0, MM_W);
  const vy = clamp((-ty / cam.z) * mm, 0, MM_H);

  return (
    <div className={cn(CONTAINER, "h-full pb-5")}>
      <div
        ref={boxRef}
        onMouseEnter={() => setHot(true)}
        onMouseLeave={() => setHot(false)}
        className={cn(
          "mx-auto flex h-full min-h-0 w-full max-w-[1360px] flex-col overflow-hidden rounded-[26px] border bg-surface transition-[border-color,box-shadow] duration-300",
          framed && hot
            ? "border-accent/45 shadow-[0_0_0_4px_color-mix(in_oklab,var(--accent)_12%,transparent),0_40px_80px_-40px_oklch(0.2_0.04_155/0.4)]"
            : "border-border shadow-[0_30px_70px_-45px_oklch(0.2_0.04_155/0.35)]",
        )}
      >
        {/* Window bar */}
        <div className="flex h-12 shrink-0 items-center gap-4 border-b border-border px-4 text-[12.5px]">
          <span className="flex items-center gap-1.5" aria-hidden="true">
            <i className="size-2.5 rounded-full bg-border-strong" />
            <i className="size-2.5 rounded-full bg-border-strong" />
            <i className="size-2.5 rounded-full bg-accent" />
          </span>
          <span className="font-medium text-fg-muted">wayfind-flow.canvas</span>
          <span
            className={cn(
              "hidden items-center rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium transition-colors duration-300 lg:inline-flex",
              framed && hot ? "border-accent/40 bg-accent-soft text-accent-ink" : "border-border text-fg-subtle",
            )}
          >
            {!framed ? "Scroll to frame it" : hot ? "Scrolling steps" : "Hover and scroll to play"}
          </span>
          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={prev}
              aria-label="Previous step"
              disabled={p <= 0.045}
              className="grid size-7 place-items-center rounded-lg border border-border text-fg-muted transition-colors hover:border-border-strong hover:text-fg disabled:opacity-35"
            >
              <CaretLeft size={12} weight="bold" />
            </button>
            <span className="min-w-[5.5rem] text-center font-medium text-fg-muted tabular-nums" aria-live="polite">
              {p < INTRO ? "Overview" : `Step ${active + 1} of ${N}`}
            </span>
            <button
              type="button"
              onClick={next}
              aria-label="Next step"
              disabled={p >= 0.9}
              className="grid size-7 place-items-center rounded-lg border border-border text-fg-muted transition-colors hover:border-border-strong hover:text-fg disabled:opacity-35"
            >
              <CaretRight size={12} weight="bold" />
            </button>
            <span className="rounded-full bg-surface-2 px-2.5 py-0.5 font-medium tabular-nums text-fg-subtle">
              {Math.round(cam.z * 100)}%
            </span>
            <button
              type="button"
              onClick={() => {
                const next = document.getElementById("sources");
                if (next) scrollToSection(next);
              }}
              className="ml-1 inline-flex h-7 items-center gap-1 rounded-full border border-border px-3 text-[12px] font-medium text-fg-muted transition-colors hover:border-border-strong hover:text-fg"
            >
              Skip <ArrowDown size={12} weight="bold" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Canvas */}
        <div
          ref={viewRef}
          onPointerMove={onCanvasMove}
          onPointerLeave={() => setCursorOn(false)}
          className={cn("relative min-h-0 flex-1 overflow-hidden bg-bg-subtle", cursorOn && "cursor-none")}
        >
          {/* The animation's cursor: a mint ring with a green edge and up/down chevrons (the wheel drives this
              box), gliding just behind the pointer. Transform and opacity only. */}
          <motion.div
            aria-hidden="true"
            className="pointer-events-none absolute left-0 top-0 z-30"
            style={{ x: reducedMotion ? mx : sx, y: reducedMotion ? my : sy }}
          >
            <span
              className={cn(
                "-ml-4 -mt-4 grid size-8 place-items-center rounded-full border-[1.5px] bg-accent-soft/55 text-accent-ink shadow-[0_8px_20px_-10px_var(--accent)] backdrop-saturate-150 transition-[opacity,transform,border-color] duration-200 dark:text-accent",
                framed ? "border-accent" : "border-dashed border-accent/60",
                cursorOn ? "scale-100 opacity-100" : "scale-75 opacity-0",
              )}
            >
              <motion.span className="flex flex-col items-center -space-y-0.5" style={{ y: nudge }}>
                <CaretUp size={10} weight="bold" />
                <CaretDown size={10} weight="bold" />
              </motion.span>
            </span>
          </motion.div>
          {/* Spotlight: a soft glow where the focused card sits (static gradient; only its opacity changes). */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 transition-opacity duration-700"
            style={{
              opacity: inStep ? 1 : 0,
              background: "radial-gradient(34% 58% at 64% 48%, color-mix(in oklab, var(--accent) 17%, transparent), transparent 72%)",
            }}
          />
          {/* Dot grid: one oversized static pattern, shifted by transform only (no repaint per frame). */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute will-change-transform"
            style={{
              left: -DOT,
              top: -DOT,
              right: -DOT,
              bottom: -DOT,
              backgroundImage: "radial-gradient(var(--border-strong) 1px, transparent 1.2px)",
              backgroundSize: `${DOT}px ${DOT}px`,
              transform: `translate3d(${((tx % DOT) + DOT) % DOT}px, ${((ty % DOT) + DOT) % DOT}px, 0)`,
            }}
          />
          <div
            className="absolute left-0 top-0 origin-top-left will-change-transform"
            style={{ width: W, height: H, transform: `translate3d(${tx}px, ${ty}px, 0) scale(${cam.z})` }}
          >
            <svg className="absolute inset-0 overflow-visible" width={W} height={H} aria-hidden="true">
              {NODE_X.slice(0, -1).map((_, k) => (
                <Wire key={k} k={k} lit={p < INTRO ? 0.3 : Math.round(clamp((p - stepStart(k + 1)) / TRAVEL) * 200) / 200} />
              ))}
            </svg>

            <span className="absolute text-[26px] font-semibold tracking-tight text-fg-subtle/55" style={{ left: 44, top: 22 }}>
              #wayfind-flow
            </span>

            {NOTES.map((n, i) => (
              <Sticky key={i} {...n} dim={end} />
            ))}

            {STEPS.map((s, i) => (
              <NodeCard
                key={s.tab}
                i={i}
                step={s}
                focused={inStep && active === i}
                inactive={inStep && active !== i}
                done={p >= stepStart(i) + STEP}
                dim={end}
                t={p < INTRO ? 0.9 : localT(p, i)}
              />
            ))}
          </div>

          {/* A fade in the canvas colour under the text, so the previous step's card melts away behind it. */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0"
            style={{
              opacity: curtain,
              width: curtainSolid + 56,
              backgroundImage: `linear-gradient(to right, var(--bg-subtle) ${curtainSolid}px, transparent)`,
            }}
          />

          {/* Step text, set straight on the canvas: a large serif-italic numeral, the title and the line. */}
          <div
            className="pointer-events-none absolute inset-y-0 left-0 flex w-[34%] max-w-[23rem] flex-col justify-center pl-8 pr-2 xl:pl-12"
            style={{ opacity: captionOpacity }}
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={active}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.3, ease: EASE }}
              >
                <span
                  aria-hidden="true"
                  className="block select-none font-serif text-[clamp(4.5rem,8vw,7.5rem)] font-normal italic leading-[0.85] tracking-[-0.02em] text-brand-light/45"
                >
                  0{active + 1}
                </span>
                <h3 className="mt-3 text-balance text-[clamp(1.4rem,2.1vw,1.9rem)] font-semibold leading-[1.1] tracking-[-0.03em]">
                  {STEPS[active].title}
                </h3>
                <p className="mt-3 max-w-[20rem] text-pretty text-[14.5px] leading-relaxed text-fg-muted">
                  {STEPS[active].caption}
                </p>
                <span className="mt-5 inline-flex items-center gap-2 text-[12.5px] font-medium text-fg-subtle">
                  <span className="flex gap-1" aria-hidden="true">
                    {STEPS.map((_, k) => (
                      <i
                        key={k}
                        className={cn("h-1 rounded-full transition-all duration-300", k === active ? "w-6 bg-accent" : "w-1.5 bg-border-strong")}
                      />
                    ))}
                  </span>
                  Step {active + 1} of {N}
                </span>
              </motion.div>
            </AnimatePresence>
          </div>

          {/* End state */}
          <div
            className="absolute inset-0 grid place-items-center bg-bg-subtle/70 text-center backdrop-blur-[3px]"
            style={{ opacity: end, pointerEvents: end > 0.6 ? "auto" : "none" }}
          >
            <div style={{ transform: `translateY(${(1 - end) * 14}px)` }}>
              <p className="text-[3.25rem] font-semibold leading-none tracking-[-0.04em] md:text-[4.5rem]">
                Your <span className="text-brand">turn.</span>
              </p>
              <p className="mt-3 text-[15px] text-fg-muted">Keep scrolling, the page continues below.</p>
              <Link
                href={signedIn ? "/dashboard" : "/signup"}
                className="group mt-5 inline-flex h-12 items-center gap-2 rounded-full bg-fg pl-6 pr-5 text-[15px] font-semibold text-bg transition-[opacity,transform] duration-200 hover:opacity-90 active:scale-[0.98]"
              >
                {signedIn ? "Open your feed" : "Create your feed"}
                <ArrowRight size={16} weight="bold" className="transition-transform group-hover:translate-x-0.5" />
              </Link>
            </div>
          </div>

          {/* First-time cue */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute bottom-6 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-fg px-4 py-2 text-[13px] font-medium text-bg shadow-[0_14px_30px_-14px_oklch(0.3_0.04_155/0.5)] transition-opacity duration-300 dark:bg-band dark:text-band-fg"
            style={{ opacity: framed && atStart ? 1 : 0 }}
          >
            Scroll over the box to begin
            <ArrowDown size={14} weight="bold" className="animate-bounce" />
          </div>

          {/* Minimap */}
          <div
            className="absolute bottom-4 right-4 hidden overflow-hidden rounded-xl border border-border bg-surface/90 backdrop-blur sm:block"
            style={{ width: MM_W + 2, height: MM_H + 2 }}
            aria-hidden="true"
          >
            {STEPS.map((_, i) => (
              <i
                key={i}
                className={cn(
                  "absolute rounded-[3px] transition-colors duration-300",
                  inStep && active === i ? "bg-accent" : p >= stepStart(i) + STEP ? "bg-accent/45" : "bg-border-strong",
                )}
                style={{ left: NODE_X[i] * mm, top: NODE_Y[i] * mm, width: NW * mm, height: NH * mm }}
              />
            ))}
            <i
              className="absolute rounded-[4px] border border-accent"
              style={{
                left: vx,
                top: vy,
                width: Math.min((vw / cam.z) * mm, MM_W - vx),
                height: Math.min((vh / cam.z) * mm, MM_H - vy),
              }}
            />
          </div>

          {/* Progress */}
          <i className="absolute bottom-0 left-0 h-[3px] w-full origin-left bg-accent" style={{ transform: `scaleX(${p})` }} />
        </div>

        {/* Step tabs */}
        <div
          className="flex shrink-0 items-center justify-center gap-2 border-t border-border bg-surface px-4 py-2.5"
          role="tablist"
          aria-label="Walkthrough steps"
        >
          {STEPS.map((s, i) => {
            const on = (inStep && active === i) || (p >= OUTRO && i === N - 1);
            return (
              <button
                key={s.tab}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => goTo(i)}
                className={cn(
                  "relative flex items-center gap-2 overflow-hidden rounded-full border px-4 py-1.5 text-[13px] font-medium transition-[background-color,border-color,color] duration-200",
                  on ? "border-fg bg-fg text-bg" : "border-border text-fg-muted hover:border-border-strong hover:text-fg",
                )}
              >
                <span className={cn("text-[11.5px] tabular-nums", on ? "text-accent" : "text-fg-subtle")}>0{i + 1}</span>
                {s.tab}
                <i
                  aria-hidden="true"
                  className="absolute inset-x-4 bottom-0 h-[2px] origin-left rounded-full bg-accent"
                  style={{ transform: `scaleX(${clamp((p - stepStart(i)) / STEP)})` }}
                />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

const Wire = memo(function Wire({ k, lit }: { k: number; lit: number }) {
  const d = wirePath(k);
  return (
    <g>
      <path d={d} fill="none" stroke="var(--border-strong)" strokeWidth={2} strokeDasharray="6 7" />
      <path d={d} fill="none" stroke="var(--accent)" strokeWidth={3} strokeLinecap="round" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - lit} />
      <Port x={NODE_X[k] + NW} y={NODE_Y[k] + 28} on={lit > 0} />
      <Port x={NODE_X[k + 1]} y={NODE_Y[k + 1] + 28} on={lit >= 1} />
    </g>
  );
});

function Port({ x, y, on }: { x: number; y: number; on: boolean }) {
  return <circle cx={x} cy={y} r={6} fill="var(--surface)" stroke={on ? "var(--accent)" : "var(--border-strong)"} strokeWidth={2} />;
}

const Sticky = memo(function Sticky({ x, y, r, text, dim }: { x: number; y: number; r: number; text: string; dim: number }) {
  return (
    <div
      className="absolute w-[206px] rounded-lg px-4 pb-4 pt-[18px] text-[15px] font-semibold leading-snug text-fg shadow-[0_12px_26px_-14px_oklch(0.2_0.02_160/0.55)]"
      style={{
        left: x,
        top: y,
        transform: `rotate(${r}deg)`,
        background: "color-mix(in oklab, var(--accent) 30%, var(--surface))",
        opacity: lerp(1, 0.4, dim),
      }}
    >
      <i className="absolute -top-2 left-1/2 h-3.5 w-14 -translate-x-1/2 -rotate-[3deg] rounded-[2px] bg-fg/10" aria-hidden="true" />
      {text}
    </div>
  );
});

/** One step card. Memoised: only a card whose own props change re-renders while the camera moves. */
const NodeCard = memo(function NodeCard({
  i,
  step,
  focused,
  inactive,
  done,
  dim,
  t,
}: {
  i: number;
  step: Step;
  focused: boolean;
  /** Not the card in focus during the walk-through: dimmed, so the focused one stands out. */
  inactive: boolean;
  done: boolean;
  dim: number;
  t: number;
}) {
  return (
    <div
      className={cn(
        "absolute flex flex-col rounded-[22px] border bg-surface transition-[border-color,box-shadow,opacity] duration-500",
        focused
          ? "border-accent shadow-[0_0_0_6px_var(--accent-soft),0_30px_70px_-30px_var(--accent)]"
          : "border-border shadow-[0_18px_40px_-26px_oklch(0.2_0.03_155/0.35)]",
      )}
      style={{ left: NODE_X[i], top: NODE_Y[i], width: NW, height: NH, opacity: lerp(inactive ? 0.4 : 1, 0.5, dim) }}
    >
      <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-border px-5">
        <i className={cn("size-3 rounded-full transition-colors duration-300", focused || done ? "bg-accent" : "bg-border-strong")} />
        <span className="text-[13px] font-semibold tabular-nums text-accent-ink dark:text-accent">0{i + 1}</span>
        <span className="text-[17px] font-semibold tracking-[-0.015em]">{step.title}</span>
        {done && (
          <motion.span
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ type: "spring", stiffness: 300, damping: 18 }}
            className="ml-auto grid size-6 place-items-center rounded-full bg-accent text-accent-fg"
          >
            <Check size={13} weight="bold" />
          </motion.span>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-hidden p-4">
        <div className="relative h-full">
          <NodeBody i={i} t={t} />
        </div>
      </div>
    </div>
  );
});

function NodeBody({ i, t }: { i: number; t: number }) {
  return (
    <>
      {i === 0 && <SignUpBody t={t} />}
      {i === 1 && <ResumeBody t={t} />}
      {i === 2 && <MatchBody t={t} />}
      {i === 3 && <AlertsBody t={t} />}
    </>
  );
}

function Screen({ i, t }: { i: number; t: number }) {
  return (
    <div className="relative rounded-2xl border border-border bg-surface p-5 shadow-[0_1px_2px_oklch(0.2_0.02_155/0.05),0_30px_60px_-30px_oklch(0.2_0.04_155/0.35)] dark:shadow-[0_30px_60px_-30px_rgb(0_0_0/0.8)]">
      {i === 0 && <SignUpBody t={t} />}
      {i === 1 && <ResumeBody t={t} />}
      {i === 2 && <MatchBody t={t} />}
      {i === 3 && <AlertsBody t={t} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Phones / short windows / reduced motion: stacked steps
// ---------------------------------------------------------------------------

const PLAY_S = 2.6; // one step's demo
const HOLD_S = 1.4; // pause on the finished state before moving on

function StoryStacked({ signedIn, reduced }: { signedIn: boolean; reduced: boolean }) {
  // Phones: a guided, self-playing carousel (the touch version of the desktop canvas). Each step's
  // demo plays when its card is in front, then the carousel glides to the next one. Story-style
  // progress bars show where you are; tapping one jumps there. Any swipe or tap hands control to
  // the visitor (auto-play stops). Tablets (md+) keep the two-column grid.
  const phone = useMedia("(max-width: 767px)");
  const wrapRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const sectionInView = useInView(wrapRef, { amount: 0.4 });
  const [active, setActive] = useState(0);
  const [run, setRun] = useState(0);
  const [auto, setAuto] = useState(true);
  const autoRef = useRef(true);
  const timerRef = useRef(0);
  const settleRef = useRef(0);
  const programmatic = useRef(false);

  useEffect(() => () => {
    window.clearTimeout(timerRef.current);
    window.clearTimeout(settleRef.current);
  }, []);

  const scrollToCard = (i: number) => {
    const el = listRef.current;
    const card = el?.children[i] as HTMLElement | undefined;
    if (!el || !card) return;
    programmatic.current = true;
    el.scrollTo({ left: card.offsetLeft - el.offsetLeft - (el.clientWidth - card.offsetWidth) / 2, behavior: reduced ? "auto" : "smooth" });
  };

  const goTo = (i: number, byUser: boolean) => {
    window.clearTimeout(timerRef.current);
    if (byUser) {
      autoRef.current = false;
      setAuto(false);
    }
    setActive(i);
    setRun((r) => r + 1);
    scrollToCard(i);
  };

  const stopAuto = () => {
    if (!autoRef.current) return;
    autoRef.current = false;
    setAuto(false);
    window.clearTimeout(timerRef.current);
  };

  const onStepDone = (i: number) => {
    if (!autoRef.current) return;
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      if (autoRef.current) goTo((i + 1) % STEPS.length, false);
    }, HOLD_S * 1000);
  };

  // Work out which card is in front once a swipe (or our own glide) settles.
  const onScroll = () => {
    window.clearTimeout(settleRef.current);
    settleRef.current = window.setTimeout(() => {
      const el = listRef.current;
      if (!el || el.scrollWidth <= el.clientWidth) return;
      const mid = el.scrollLeft + el.clientWidth / 2;
      let best = 0;
      let dist = Infinity;
      Array.from(el.children).forEach((c, idx) => {
        const card = c as HTMLElement;
        const d = Math.abs(card.offsetLeft - el.offsetLeft + card.offsetWidth / 2 - mid);
        if (d < dist) {
          dist = d;
          best = idx;
        }
      });
      const wasOurs = programmatic.current;
      programmatic.current = false;
      if (!wasOurs && best !== active) {
        setActive(best);
        setRun((r) => r + 1);
      }
    }, 110);
  };

  return (
    <div ref={wrapRef} className={cn(CONTAINER, "pb-20 lg:pb-28")}>
      <SectionTitle />

      {/* Phones: story-style progress, doubling as step tabs */}
      <div role="tablist" aria-label="Steps" className="mt-8 grid grid-cols-4 gap-2 md:hidden">
        {STEPS.map((s, i) => {
          const on = i === active;
          return (
            <button
              key={s.tab}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => goTo(i, true)}
              className="group flex flex-col gap-2 pt-1 text-left"
            >
              <span className="relative h-1 overflow-hidden rounded-full bg-border">
                {(i < active || (on && (!auto || reduced))) && <span className="absolute inset-0 rounded-full bg-accent" />}
                {on && auto && !reduced && sectionInView && (
                  <motion.span
                    key={run}
                    className="absolute inset-0 origin-left rounded-full bg-accent"
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: PLAY_S + HOLD_S, ease: "linear" }}
                  />
                )}
              </span>
              <span className={cn("text-[12px] font-medium leading-none transition-colors", on ? "text-fg" : "text-fg-subtle")}>
                <span className="font-mono text-[10.5px] text-fg-subtle">0{i + 1}</span> {s.tab}
              </span>
            </button>
          );
        })}
      </div>

      <ol
        ref={listRef}
        onScroll={onScroll}
        onTouchStart={() => {
          programmatic.current = false;
          stopAuto();
        }}
        onPointerDown={(e) => e.pointerType !== "mouse" && stopAuto()}
        aria-label="How it works, swipe to see each step"
        className="mt-5 flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain px-5 pb-2 [-ms-overflow-style:none] [scrollbar-width:none] max-md:-mx-5 md:mt-12 md:grid md:snap-none md:grid-cols-2 md:gap-x-8 md:gap-y-14 md:overflow-visible md:px-0 md:pb-0 [&::-webkit-scrollbar]:hidden"
      >
        {STEPS.map((s, i) => (
          <StackedStep
            key={s.tab}
            i={i}
            step={s}
            reduced={reduced}
            phone={phone}
            playing={phone && !reduced && sectionInView && i === active}
            run={run}
            onDone={() => onStepDone(i)}
          />
        ))}
      </ol>

      {phone && !auto && (
        <p className="mt-3 text-center text-[12px] text-fg-subtle md:hidden">Swipe or tap a step</p>
      )}

      <div className="mt-8 md:mt-12">
        <Link
          href={signedIn ? "/dashboard" : "/signup"}
          className="group inline-flex h-12 items-center gap-2 rounded-full bg-fg pl-6 pr-5 text-[15px] font-semibold text-bg transition-[opacity,transform] duration-200 hover:opacity-90 active:scale-[0.98] max-md:w-full max-md:justify-center"
        >
          {signedIn ? "Open your feed" : "Start with step one"}
          <ArrowRight size={16} weight="bold" />
        </Link>
      </div>
    </div>
  );
}

/** Plays one step's demo from the start on mount (remounted, via key, for every replay). */
function PlayingScreen({ i, onDone }: { i: number; onDone: () => void }) {
  const [t, setT] = useState(0);
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  });
  useEffect(() => {
    const controls = animate(0, 1, {
      duration: PLAY_S,
      ease: "linear",
      onUpdate: (v) => setT(Math.round(v * 40) / 40),
      onComplete: () => doneRef.current(),
    });
    return () => controls.stop();
  }, []);
  return <Screen i={i} t={t} />;
}

function StackedStep({
  i,
  step,
  reduced,
  phone,
  playing,
  run,
  onDone,
}: {
  i: number;
  step: Step;
  reduced: boolean;
  phone: boolean;
  playing: boolean;
  run: number;
  onDone: () => void;
}) {
  const ref = useRef<HTMLLIElement>(null);
  const inView = useInView(ref, { once: true, margin: "-20% 0px" });
  const [played, setT] = useState(0);
  // Reduced motion: show the finished state (derived here, so hydration and the first paint agree).
  const t = reduced ? 1 : played;

  // Tablets: the demo plays once in view, after the page has stopped moving (so it never competes
  // with a scroll gesture), updating in 1/40 steps rather than every frame. Phones use PlayingScreen.
  useEffect(() => {
    if (phone || reduced || !inView) return;
    let lastScroll = performance.now();
    const onScroll = () => (lastScroll = performance.now());
    window.addEventListener("scroll", onScroll, { passive: true });
    let controls: ReturnType<typeof animate> | undefined;
    let timer = 0;
    const start = () => {
      if (performance.now() - lastScroll < 160) {
        timer = window.setTimeout(start, 80);
        return;
      }
      controls = animate(0, 1, { duration: PLAY_S, ease: "linear", onUpdate: (v) => setT(Math.round(v * 40) / 40) });
    };
    start();
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
      controls?.stop();
    };
  }, [inView, reduced, phone]);

  return (
    <li
      ref={ref}
      className={cn(
        "flex min-w-0 shrink-0 basis-[88%] snap-center flex-col max-md:rounded-[26px] max-md:border max-md:bg-surface max-md:p-4 max-md:transition-[border-color,box-shadow,opacity] max-md:duration-300 md:basis-auto",
        phone && playing ? "max-md:border-accent/40 max-md:shadow-[0_18px_40px_-22px_var(--accent)]" : "max-md:border-border",
        phone && !playing && "max-md:opacity-80",
      )}
    >
      <div className="flex items-start gap-3.5">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-[13px] font-semibold tabular-nums text-accent-fg">
          {i + 1}
        </span>
        <div>
          <h3 className="text-[19px] font-semibold tracking-[-0.015em]">{step.title}</h3>
          <p className="mt-1.5 max-w-md text-pretty text-[15px] leading-relaxed text-fg-muted max-md:text-[14px]">{step.caption}</p>
        </div>
      </div>
      <div
        className="pointer-events-none mt-4 flex-1 rounded-[22px] border border-border bg-bg-subtle p-3 sm:p-6"
        style={{ backgroundImage: "radial-gradient(var(--border-strong) 1px, transparent 1.2px)", backgroundSize: "20px 20px" }}
      >
        <div className="mx-auto max-w-[440px]">
          {phone ? (
            playing ? (
              <PlayingScreen key={run} i={i} onDone={onDone} />
            ) : (
              <Screen i={i} t={1} />
            )
          ) : (
            <Screen i={i} t={t} />
          )}
        </div>
      </div>
      <p className="mt-3 flex items-center gap-1.5 text-[12px] font-medium text-accent-ink md:hidden">
        <Check size={12} weight="bold" /> {step.note}
      </p>
    </li>
  );
}

// ---------------------------------------------------------------------------
// Step screens (t: 0 → 1 drives each one)
// ---------------------------------------------------------------------------

/**
 * The demo pointer. It is placed inside the element it clicks (so it always lands exactly on it),
 * glides in from an offset with the step's progress, and ripples when it "clicks".
 * `at` is the tip's resting point as a percentage of the target; `from` is the starting offset in px.
 */
function Pointer({
  move,
  show,
  pressed = false,
  at = [60, 60],
  from = [90, 70],
}: {
  move: number;
  show: boolean;
  pressed?: boolean;
  at?: [number, number];
  from?: [number, number];
}) {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute z-20 transition-opacity duration-200"
      style={{
        left: `${at[0]}%`,
        top: `${at[1]}%`,
        opacity: show ? 1 : 0,
        transform: `translate3d(${(1 - move) * from[0]}px, ${(1 - move) * from[1]}px, 0)`,
      }}
    >
      {pressed && (
        <span className="absolute -left-4 -top-4 size-8 rounded-full border-2 border-accent [animation:wf-ping-ring_0.5s_ease-out]" />
      )}
      <svg
        width="20"
        height="26"
        viewBox="0 0 20 26"
        className="relative"
        style={{ filter: "drop-shadow(0 2px 3px rgb(0 0 0 / 0.28))", transform: pressed ? "scale(0.9)" : undefined, transformOrigin: "3px 2px", transition: "transform 120ms" }}
      >
        <path
          d="M3 2 L3 20.5 L7.6 16.2 L10.6 23.4 L13.6 22.1 L10.6 15 L16.6 14.8 Z"
          fill="var(--fg)"
          stroke="var(--surface)"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </svg>
      <span className="absolute left-[15px] top-[19px] whitespace-nowrap rounded-md bg-accent px-1.5 py-0.5 text-[10px] font-semibold leading-none text-accent-fg shadow-[0_4px_10px_-4px_var(--accent)]">
        You
      </span>
    </span>
  );
}

const pop = (v: number) => ({ opacity: clamp(v), transform: `translateY(${(1 - clamp(v)) * 8}px) scale(${0.94 + clamp(v) * 0.06})` });

function SignUpBody({ t }: { t: number }) {
  const email = "ayesha@itu.edu.pk";
  const typed = email.slice(0, Math.round(clamp((t - 0.05) / 0.35) * email.length));
  const move = ease((t - 0.42) / 0.2);
  const pressed = t > 0.62 && t < 0.7;
  const sent = clamp((t - 0.68) / 0.12);
  return (
    <div className="relative">
      <p className="text-[17px] font-semibold tracking-[-0.015em]">Create your account</p>
      <p className="mt-0.5 text-[13px] text-fg-subtle">Free for students</p>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <span className="flex h-10 items-center justify-center gap-2 rounded-xl border border-border text-[13px] font-medium">
          <GoogleBrandIcon className="size-4" /> Google
        </span>
        <span className="flex h-10 items-center justify-center gap-2 rounded-xl border border-border text-[13px] font-medium">
          <GitHubBrandIcon className="size-4" /> GitHub
        </span>
      </div>
      <div className="my-3.5 flex items-center gap-3 text-[11px] text-fg-subtle">
        <span className="h-px flex-1 bg-border" /> or <span className="h-px flex-1 bg-border" />
      </div>
      <div className={cn("flex h-11 items-center rounded-xl border bg-bg px-3.5 text-[14px] transition-colors", t > 0.03 && t < 0.45 ? "border-accent ring-4 ring-accent/15" : "border-border")}>
        {typed ? <span>{typed}</span> : <span className="text-fg-subtle">you@university.edu</span>}
        {t > 0.03 && t < 0.45 && <span className="ml-px h-4 w-px animate-pulse bg-fg" />}
      </div>
      <div
        className="relative mt-2.5 flex h-11 items-center justify-center rounded-xl bg-fg text-[14px] font-semibold text-bg transition-transform duration-150"
        style={{ transform: pressed ? "scale(0.97)" : undefined }}
      >
        Create account
        <Pointer move={move} show={t > 0.4 && t < 0.97} pressed={pressed} at={[76, 56]} from={[120, 90]} />
      </div>
      <div
        className="mx-auto mt-3 flex w-fit items-center gap-1.5 rounded-full bg-accent px-3.5 py-1.5 text-[12.5px] font-semibold text-accent-fg shadow-[0_10px_24px_-10px_var(--accent)]"
        style={pop(sent)}
      >
        <Check size={13} weight="bold" /> Account ready
      </div>
    </div>
  );
}

function ResumeBody({ t }: { t: number }) {
  const up = ease(t / 0.36);
  const skills = ["React", "Python", "SQL", "Figma", "Docker", "Next.js"];
  const facts = clamp((t - 0.82) / 0.12);
  return (
    <div>
      <div
        className={cn(
          "grid place-items-center rounded-xl border-2 border-dashed px-4 py-4 text-center transition-colors duration-300",
          up < 1 ? "border-accent/50 bg-accent-soft/40" : "border-border bg-bg",
        )}
      >
        <CloudArrowUp size={22} className={up < 1 ? "text-accent" : "text-fg-subtle"} aria-hidden="true" />
        <p className="mt-1 text-[12.5px] font-medium text-fg-muted">Drop your resume · PDF, DOC or DOCX</p>
      </div>

      <div className="mt-3 flex items-center gap-3 rounded-xl border border-border px-3 py-2.5">
        <span className="grid size-9 place-items-center rounded-lg bg-accent-soft text-accent-ink">
          <FileText size={17} weight="duotone" />
        </span>
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block text-[13.5px] font-medium">resume.pdf</span>
          <span className="block text-[11.5px] text-fg-subtle">{up < 1 ? "Reading your resume…" : "Profile filled in"}</span>
        </span>
        <span className="text-[12px] font-medium tabular-nums text-fg-subtle">{Math.round(up * 100)}%</span>
      </div>
      <div className="mt-2 h-1 overflow-hidden rounded-full bg-border">
        <div className="h-full origin-left rounded-full bg-accent" style={{ transform: `scaleX(${up})` }} />
      </div>

      <p className="mt-4 text-[12px] font-medium text-fg-muted" style={{ opacity: clamp((t - 0.38) / 0.08) }}>
        Skills found
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {skills.map((s, k) => (
          <span
            key={s}
            className="rounded-full border border-accent/30 bg-accent-soft px-2.5 py-1 text-[12px] font-medium text-accent-ink"
            style={pop((t - 0.42 - k * 0.06) / 0.08)}
          >
            {s}
          </span>
        ))}
      </div>
      <div className="mt-3.5 grid grid-cols-2 gap-2 text-[12px]" style={pop(facts)}>
        <span className="rounded-lg bg-surface-2 px-2.5 py-2">
          <span className="block text-fg-subtle">Level</span>
          <span className="font-medium">Undergraduate · Y3</span>
        </span>
        <span className="rounded-lg bg-surface-2 px-2.5 py-2">
          <span className="block text-fg-subtle">Field</span>
          <span className="font-medium">Computer Science</span>
        </span>
      </div>
    </div>
  );
}

function MatchBody({ t }: { t: number }) {
  const rows = [
    { title: "Frontend Developer Intern", sub: "Remote · closes in 9d", score: 94 },
    { title: "Build with AI Hackathon", sub: "Lahore · this weekend", score: 89 },
    { title: "DAAD Master’s Scholarship", sub: "Germany · fully funded", score: 81 },
    { title: "Codeforces Round (Div. 3)", sub: "Online · Saturday", score: 72 },
  ];
  const move = ease((t - 0.6) / 0.16);
  const saved = t > 0.8;
  return (
    <div className="relative">
      <div className="flex items-center justify-between">
        <p className="text-[15px] font-semibold tracking-[-0.01em]">For you</p>
        <span className="text-[12px] tabular-nums text-fg-subtle">Sorted by match</span>
      </div>
      <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-1.5">
        {rows.map((r, k) => {
          const v = clamp((t - k * 0.09) / 0.36);
          return (
            <div
              key={r.title}
              className={cn(
                "flex min-w-0 items-center gap-3 rounded-xl border px-3 py-2.5 transition-colors duration-300",
                k === 0 && saved ? "border-accent/40 bg-accent-soft/60" : "border-border bg-surface",
              )}
              style={{ opacity: lerp(0.25, 1, clamp(v * 2.5)), transform: `translateY(${(1 - ease(v)) * 10}px)` }}
            >
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block text-[13.5px] font-medium sm:truncate">{r.title}</span>
                <span className="mt-0.5 block truncate text-[11.5px] text-fg-subtle">{r.sub}</span>
              </span>
              {k === 0 && (
                <span className="relative grid place-items-center">
                  <BookmarkSimple
                    size={16}
                    weight={saved ? "fill" : "regular"}
                    className={saved ? "text-accent" : "text-fg-subtle"}
                    aria-hidden="true"
                  />
                  <Pointer move={move} show={t > 0.58 && t < 0.97} pressed={t > 0.76 && t < 0.82} at={[50, 50]} from={[-70, 110]} />
                </span>
              )}
              <span
                className={cn(
                  "inline-flex h-7 min-w-[2.9rem] items-center justify-center rounded-lg text-[13px] font-semibold tabular-nums",
                  r.score >= 85 ? "bg-accent text-accent-fg" : "bg-accent-soft text-accent-ink",
                )}
              >
                {Math.round(r.score * ease(v))}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function AlertsBody({ t }: { t: number }) {
  const items = [
    { at: 0.12, title: "New 94% match", body: "Build with AI Hackathon · GDG Lahore", meta: "closes in 5d", icon: "spark" as const },
    { at: 0.38, title: "Deadline in 3 days", body: "Frontend Developer Intern · Remote", meta: "saved", icon: "bell" as const },
    { at: 0.62, title: "New 88% match", body: "ML Research Intern · University AI lab", meta: "remote", icon: "spark" as const },
  ];
  const count = items.filter((n) => t >= n.at).length;
  const chip = clamp((t - 0.82) / 0.1);
  return (
    <div>
      <div className="flex items-center justify-between">
        <p className="text-[15px] font-semibold tracking-[-0.01em]">Notifications</p>
        <span className="relative grid size-9 place-items-center rounded-xl border border-border text-fg-muted">
          <BellRinging size={17} weight={count ? "fill" : "regular"} className={count ? "text-accent" : undefined} />
          {count > 0 && (
            <span className="absolute -right-1.5 -top-1.5 grid size-[18px] place-items-center rounded-full bg-accent text-[10px] font-bold tabular-nums text-accent-fg ring-2 ring-surface">
              {count}
            </span>
          )}
        </span>
      </div>
      <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-2">
        {items.map((n) => (
          <div
            key={n.title + n.body}
            className="flex min-w-0 items-start gap-3 rounded-xl border border-border bg-surface px-3 py-2.5"
            style={pop((t - n.at) / 0.1)}
          >
            <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent-ink">
              {n.icon === "spark" ? <Sparkle size={13} weight="fill" /> : <BellRinging size={13} weight="fill" />}
            </span>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-semibold">{n.title}</span>
                <span className="text-[11px] text-fg-subtle">{n.meta}</span>
              </span>
              <span className="mt-0.5 block text-[12px] text-fg-muted sm:truncate">{n.body}</span>
            </span>
          </div>
        ))}
      </div>
      <div
        className="mt-3 flex w-fit items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1 text-[12px] font-semibold text-accent-ink"
        style={pop(chip)}
      >
        <MapPin size={12} weight="fill" /> A hackathon near you, too
      </div>
    </div>
  );
}
