"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Industry-standard "headroom" smart header hook:
 * - Always visible near the top of the page (scrollY <= topOffset).
 * - Smoothly hides when scrolling down past `topOffset` once downward travel exceeds `downDelta`.
 * - Reveals immediately when scrolling back up (travel >= `upDelta`).
 * - When `revealOnStopMs > 0`, also reveals automatically once scrolling stops for that many ms,
 *   so the header only hides while actively scrolling down.
 * - Stays visible whenever `pinned` is true or `shouldPin()` returns true (e.g. open popover/input).
 */
export function useHeaderVisible({
  pinned = false,
  shouldPin,
  topOffset = 56,
  downDelta = 12,
  upDelta = 8,
  revealOnStopMs = 280,
}: {
  pinned?: boolean;
  shouldPin?: () => boolean;
  topOffset?: number;
  downDelta?: number;
  upDelta?: number;
  /** If > 0, re-show the header automatically once scrolling stops for this duration (ms). */
  revealOnStopMs?: number;
} = {}) {
  const [visible, setVisible] = useState(true);
  const lastY = useRef(0);
  const raf = useRef<number | null>(null);
  const stopTimer = useRef<number | null>(null);
  const shouldPinRef = useRef(shouldPin);

  useEffect(() => {
    shouldPinRef.current = shouldPin;
  }, [shouldPin]);

  useEffect(() => {
    lastY.current = Math.max(0, window.scrollY);

    const clearStopTimer = () => {
      if (stopTimer.current !== null) {
        window.clearTimeout(stopTimer.current);
        stopTimer.current = null;
      }
    };

    const scheduleRevealOnStop = () => {
      if (revealOnStopMs <= 0) return;
      clearStopTimer();
      stopTimer.current = window.setTimeout(() => {
        stopTimer.current = null;
        lastY.current = Math.max(0, window.scrollY);
        setVisible(true);
      }, revealOnStopMs);
    };

    const update = () => {
      raf.current = null;
      const y = Math.max(0, window.scrollY);
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);

      if (y <= topOffset || shouldPinRef.current?.()) {
        clearStopTimer();
        setVisible(true);
        lastY.current = y;
        return;
      }

      // Ignore rubber-band bounce at the very bottom of the page.
      if (maxScroll > 0 && y >= maxScroll - 4) {
        lastY.current = y;
        return;
      }

      const diff = y - lastY.current;
      if (diff >= downDelta) {
        setVisible(false);
        lastY.current = y;
      } else if (diff <= -upDelta) {
        clearStopTimer();
        setVisible(true);
        lastY.current = y;
      }
    };

    const onScroll = () => {
      scheduleRevealOnStop();
      if (raf.current === null) {
        raf.current = window.requestAnimationFrame(update);
      }
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (raf.current !== null) window.cancelAnimationFrame(raf.current);
      clearStopTimer();
    };
  }, [topOffset, downDelta, upDelta, revealOnStopMs]);

  return pinned || visible;
}
