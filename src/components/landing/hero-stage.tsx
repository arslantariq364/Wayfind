"use client";

// The landing "main page" as a curtain reveal. The hero is pinned; as you scroll, the rest of the page
// rises over it as a rounded layer with a soft shadow, and the hero behind it goes out of focus in
// proportion to how far you have scrolled: sharp at the top, blurred by the time the sheet covers it. A
// spring sits between the scroll and the blur, so it eases in as you scroll down and eases back out, a
// beat behind your hand, as you scroll up. Nothing fades to white: it is only focus.
//
// Smoothness: a live blur on a large layer is only cheap when the layer itself is not changing, because a
// changing layer has to be re-drawn and re-blurred every frame. So the moment the blur begins, the hero's
// idle animations (the pulsing dots, the floating icons, the category marquee, the feed box's demo
// cycle) are frozen (see useHeroFrozen), leaving one static layer for the graphics card to blur. The blur
// radius moves in half-pixel steps and tops out at 14px. Reduced motion: no pinning, a plain stacked page.

import { motion, useMotionValueEvent, useScroll, useSpring, useTransform } from "motion/react";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useReducedMotionSafe } from "@/lib/use-reduced-motion-safe";

/** True once scrolling has begun to blur the hero: its idle animations should hold still. */
const HeroFrozen = createContext(false);
export const useHeroFrozen = () => useContext(HeroFrozen);

const MAX_BLUR = 14; // px, reached when the sheet has fully covered the hero

export function HeroStage({ children }: { children: React.ReactNode }) {
  const reduced = useReducedMotionSafe();
  const ref = useRef<HTMLDivElement>(null);
  const [m, setM] = useState({ h: 0, vh: 0 });
  const [covered, setCovered] = useState(false);
  const [frozen, setFrozen] = useState(false);
  // Phones and tablets skip the live blur (too heavy for their GPUs): the hero still drifts and the sheet still rises.
  const [light, setLight] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1023px), (pointer: coarse)");
    const on = () => setLight(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setM({ h: el.offsetHeight, vh: window.innerHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    window.addEventListener("resize", read);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", read);
    };
  }, []);

  // Scroll distance over which the layer rises across the pinned hero.
  const pin = Math.max(0, m.h - m.vh);
  const { scrollY } = useScroll();
  const p = useTransform(scrollY, [pin, pin + Math.max(1, Math.min(m.h, m.vh))], [0, 1], { clamp: true });
  // The hero drifts up a little slower than the layer climbs.
  const y = useTransform(p, [0, 1], [0, -130]);
  // The blur follows the scroll through a spring, so it breathes in and out instead of tracking every tick.
  const eased = useSpring(p, { stiffness: 85, damping: 20, mass: 0.8 });
  const filter = useTransform(eased, (v) => {
    if (light) return "none";
    const px = Math.round(Math.min(1, Math.max(0, v)) * MAX_BLUR * 2) / 2;
    return px < 0.5 ? "none" : `blur(${px}px)`;
  });
  useMotionValueEvent(p, "change", (v) => {
    setCovered(v >= 0.999);
    setFrozen(v > 0.01);
  });

  if (reduced) return <div>{children}</div>;

  return (
    <div
      className="sticky z-0 min-h-dvh"
      data-hero-frozen={frozen}
      // Pins where the hero's bottom meets the window's bottom (or at the top, if it is shorter).
      style={{ top: m.h && m.vh ? Math.min(0, m.vh - m.h) : 0, visibility: covered ? "hidden" : "visible" }}
    >
      <HeroFrozen.Provider value={frozen}>
        <motion.div
          ref={ref}
          style={{ y, filter, willChange: frozen && !light ? "transform, filter" : "transform" }}
          className="relative"
        >
          {children}
        </motion.div>
      </HeroFrozen.Provider>
    </div>
  );
}

/**
 * The rising layer: opaque, rounded at the top, lifted by a shadow. Everything after the hero goes in it.
 */
export function RisingLayer({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative z-10">
      <div className="relative overflow-clip rounded-t-[28px] bg-bg shadow-[0_-30px_70px_-30px_oklch(0.25_0.04_155/0.28)] sm:rounded-t-[40px] dark:shadow-[0_-30px_70px_-30px_rgb(0_0_0/0.7)]">
        {/* A small grabber: a hint that this is a sheet you're pulling up */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-3 z-10 h-1 w-10 -translate-x-1/2 rounded-full bg-border-strong"
        />
        {children}
      </div>
    </div>
  );
}
