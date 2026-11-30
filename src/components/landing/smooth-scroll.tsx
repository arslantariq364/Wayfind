"use client";

// Smooth page scrolling for the landing page (Lenis). It only eases the mouse wheel on the page;
// touch devices keep native scrolling, and it is off entirely under reduced motion. The
// "How it works" canvas stops its own wheel events from reaching this, so the wheel drives the
// canvas while the cursor is over it and scrolls the page everywhere else.

import Lenis from "lenis";
import { useEffect } from "react";

type WithLenis = Window & { __lenis?: Lenis; __wfHoldUntil?: number };

// True while a link-driven scroll (nav, footer, Skip) is travelling, so it is not arrested on the way.
let programmatic = false;

export function SmoothScroll() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // Touch devices keep the browser's own momentum scrolling: it runs on the compositor and is smoother than
    // any script-driven scroll. Lenis is only for a mouse wheel.
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const lenis = new Lenis({ autoRaf: true, lerp: 0.12, wheelMultiplier: 1.35 });
    (window as WithLenis).__lenis = lenis;

    // Plain in-page links (the footer's) glide too. Clicks the nav already handled are skipped.
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href^="#"]');
      const id = a?.getAttribute("href")?.slice(1);
      const el = id ? document.getElementById(id) : null;
      if (!a || !el) return;
      e.preventDefault();
      scrollToSection(el);
      window.history.replaceState(null, "", `#${id}`);
    };
    document.addEventListener("click", onClick);

    // Stop at the frame. A section marked data-snap (the framed "How it works" screen) arrests the
    // page when you scroll across its framed position, so the walk-through starts right there; the
    // next scroll drives it. It only stops while the walk-through still has somewhere to go (going
    // down: not yet at its end; going up: not at its start), so it never traps anyone, and it needs a
    // mouse or trackpad (touch devices get the stacked layout instead).
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    let prev = window.scrollY;
    let arresting = false;
    const onScroll = () => {
      const y = window.scrollY;
      const was = prev;
      prev = y;
      const el = document.querySelector<HTMLElement>("[data-snap]");
      if (!fine || arresting || programmatic || !el) return;
      const frame = el.getBoundingClientRect().top + y - 64;
      const state = el.dataset.how ?? "start";
      const down = was < frame - 1 && y >= frame;
      const up = was > frame + 1 && y <= frame;
      if ((down && state !== "end") || (up && state !== "start")) {
        // Land exactly on the frame and drop the scroll momentum. For a moment the walk-through
        // takes the wheel regardless of what the visibility check says (it lags a frame), so the
        // tail of the same scroll gesture starts the animation instead of nudging the page.
        arresting = true;
        (window as WithLenis).__wfHoldUntil = performance.now() + 350;
        lenis.scrollTo(frame, { immediate: true, force: true });
        prev = frame;
        window.setTimeout(() => {
          arresting = false;
          prev = window.scrollY;
        }, 120);
      }
    };
    lenis.on("scroll", onScroll);
    return () => {
      lenis.off("scroll", onScroll);
      document.removeEventListener("click", onClick);
      lenis.destroy();
      delete (window as WithLenis).__lenis;
    };
  }, []);
  return null;
}

/** Scroll to a section: through Lenis when it is running, else the browser's own smooth scroll. */
export function scrollToSection(target: HTMLElement) {
  const lenis = (window as WithLenis).__lenis;
  programmatic = true;
  window.setTimeout(() => (programmatic = false), 1500);
  if (lenis) {
    // Lenis also honours the target's CSS scroll-margin; take it out so every section stops 64px
    // below the top (just under the nav) whatever margin it carries for the native fallback.
    const margin = parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
    lenis.scrollTo(target, { offset: -64 + margin, duration: 1.1 });
    return;
  }
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
}
