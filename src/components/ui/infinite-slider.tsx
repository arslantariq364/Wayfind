"use client";

// Infinite slider (after ibelick / motion-primitives), driven by the Web Animations API so the scrolling
// runs on the compositor instead of re-setting a transform from script every frame (much easier on
// phones). Speed is in px/second so the pace stays constant however long the row is; hovering eases
// to `speedOnHover` by changing the animation's playback rate. Size is tracked with a ResizeObserver.
// Rows off-screen, or held by `paused`, stop; reduced motion: the row stays still.

import { useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

type InfiniteSliderProps = {
  children: React.ReactNode;
  gap?: number;
  /** Pixels per second. */
  speed?: number;
  /** Pixels per second while hovered. */
  speedOnHover?: number;
  reverse?: boolean;
  /** Hold still (e.g. while a parent is blurred or covered); resumes when false. */
  paused?: boolean;
  className?: string;
};

export function InfiniteSlider({ children, gap = 16, speed = 60, speedOnHover, reverse = false, paused = false, className }: InfiniteSliderProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const animRef = useRef<Animation | null>(null);
  // Off-screen rows stop animating: no point repainting a marquee nobody can see while scrolling.
  const onScreen = useInView(wrapRef, { margin: "120px 0px" });
  const [width, setWidth] = useState(0);
  const reduced = useReducedMotion();

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // (Re)build the animation when the row's size, gap or speed changes, keeping its place in the loop.
  useEffect(() => {
    const el = trackRef.current;
    if (!el || reduced || !width || typeof el.animate !== "function") return;
    const half = (width + gap) / 2; // the children are rendered twice
    const prev = animRef.current;
    const progress = prev && prev.effect?.getComputedTiming().progress != null ? (prev.effect.getComputedTiming().progress as number) : 0;
    prev?.cancel();
    const anim = el.animate(
      [{ transform: "translate3d(0,0,0)" }, { transform: `translate3d(${-half}px,0,0)` }],
      { duration: (half / speed) * 1000, iterations: Infinity, easing: "linear", direction: reverse ? "reverse" : "normal" },
    );
    anim.currentTime = progress * (half / speed) * 1000;
    animRef.current = anim;
    return () => {
      anim.cancel();
      if (animRef.current === anim) animRef.current = null;
    };
  }, [width, gap, speed, reverse, reduced]);

  // Run only while visible and not held.
  useEffect(() => {
    const anim = animRef.current;
    if (!anim) return;
    if (onScreen && !paused) anim.play();
    else anim.pause();
  }, [onScreen, paused, width, gap, speed, reverse, reduced]);

  const setRate = (r: number) => {
    const anim = animRef.current;
    if (anim) anim.updatePlaybackRate(r);
  };
  const hover = speedOnHover
    ? { onMouseEnter: () => setRate(speedOnHover / speed), onMouseLeave: () => setRate(1) }
    : {};

  return (
    <div ref={wrapRef} className={cn("overflow-hidden", className)}>
      <div ref={trackRef} className="flex w-max will-change-transform" style={{ gap: `${gap}px` }} {...hover}>
        {children}
        {children}
      </div>
    </div>
  );
}
