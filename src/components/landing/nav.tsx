"use client";

// Landing nav: an always-visible tab attached to the top edge of the page (never hides on scroll), in the
// footer's soft charcoal, with concave corners where it meets the edge. It mirrors the footer's notch.
// Section links show which section you are in with a highlight that slides between them.

import { ArrowRight, List, X } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { CONTAINER } from "@/components/landing/section-heading";
import { scrollToSection } from "@/components/landing/smooth-scroll";
import { LogoMark } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { SITE } from "@/lib/site";
import { useDialog } from "@/lib/use-dialog";
import { cn } from "@/lib/utils";

const noop = () => () => {};

const links = [
  { href: "#how", label: "How it works" },
  { href: "#sources", label: "Sources" },
  { href: "#categories", label: "Categories" },
  { href: "#faq", label: "FAQ" },
];

/** Which section is under the nav, and whether the page has scrolled at all. */
function useSectionSpy() {
  const [current, setCurrent] = useState<string | null>(null);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const els = links.map((l) => document.querySelector<HTMLElement>(l.href)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setCurrent(`#${e.target.id}`);
      },
      // A thin band just below the nav: whichever section crosses it is current.
      { rootMargin: "-80px 0px -75% 0px" },
    );
    els.forEach((el) => io.observe(el));
    const top = document.getElementById("hero-title");
    const io2 = new IntersectionObserver(([e]) => {
      setScrolled(!e.isIntersecting);
      if (e.isIntersecting) setCurrent(null);
    });
    if (top) io2.observe(top);
    let was = window.scrollY > 8;
    const onScroll = () => {
      const now = window.scrollY > 8;
      if (now !== was) {
        was = now;
        setScrolled(now);
      }
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      io.disconnect();
      io2.disconnect();
      window.removeEventListener("scroll", onScroll);
    };
  }, []);
  return { current, scrolled };
}

export function Nav() {
  const [menuOpen, setMenuOpen] = useState(false);
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);

  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const { current, scrolled } = useSectionSpy();

  // Phones only: the tab slides away while you scroll down and returns the moment you scroll up (or are near
  // the top). It flips a data attribute directly, so scrolling never triggers a React render.
  const barRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    let last = window.scrollY;
    const onScroll = () => {
      const bar = barRef.current;
      if (!bar) return;
      const y = Math.max(0, window.scrollY);
      const dy = y - last;
      if (!mq.matches || y < 80) bar.dataset.hidden = "false";
      else if (dy > 6) bar.dataset.hidden = "true";
      else if (dy < -6) bar.dataset.hidden = "false";
      if (Math.abs(dy) > 6) last = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useDialog({
    open: menuOpen,
    onClose: closeMenu,
    containerRef: drawerRef,
    returnFocusRef: triggerRef,
    lockScroll: true,
    trapFocus: true,
    restoreFocus: true,
  });

  const handleAnchorClick = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    if (!href.startsWith("#")) {
      closeMenu();
      return;
    }
    e.preventDefault();
    closeMenu();
    // Wait one tick so body scroll lock releases before scrolling to the section.
    requestAnimationFrame(() => {
      const target = document.querySelector<HTMLElement>(href);
      if (!target) return;
      scrollToSection(target);
      window.history.replaceState(null, "", href);
    });
  };

  return (
    <>
      {/* One soft-charcoal tab (the footer's colour) hangs from the top edge, centred, inside a 64px sticky strip that
          keeps its place in the page's flow. The strip itself is transparent and lets clicks through. */}
      <header className="pointer-events-none sticky top-0 z-50 h-16 w-full">
        <div
          ref={barRef}
          data-hidden="false"
          className={cn(CONTAINER, "flex justify-center transition-transform duration-300 ease-out max-md:data-[hidden=true]:-translate-y-[125%]")}
        >
          <nav
            aria-label="Main"
            className={cn(
              "pointer-events-auto relative flex h-14 w-full min-w-0 max-w-full items-center justify-between gap-2 rounded-b-[26px] bg-[var(--nav-bg)] pl-3 pr-2 sm:pl-4 text-white transition-shadow duration-300 [--nav-bg:oklch(0.19_0.012_155)] md:w-auto md:justify-start md:gap-3 md:pr-3 lg:gap-6 dark:[--nav-bg:oklch(0.14_0.01_155)]",
              scrolled
                ? "shadow-[0_18px_36px_-18px_oklch(0.2_0.03_155/0.6)]"
                : "shadow-[0_12px_28px_-20px_oklch(0.2_0.03_155/0.5)]",
            )}
          >
            {/* Attached to the top edge: concave fillets flare the tab into the page's top edge, the mirror of the
                footer's notch, so the nav and footer form one pattern. */}
            <span aria-hidden="true" className="pointer-events-none absolute -left-5 top-0 hidden size-5 md:block [background:radial-gradient(circle_at_0_100%,transparent_20px,var(--nav-bg)_20px)]" />
            <span aria-hidden="true" className="pointer-events-none absolute -right-5 top-0 hidden size-5 md:block [background:radial-gradient(circle_at_100%_100%,transparent_20px,var(--nav-bg)_20px)]" />
            <Link href="/" className="flex shrink-0 items-center gap-2.5 rounded-full pr-2">
              <LogoMark className="size-8 rounded-[0.6rem] [&_rect]:!fill-white [&_path]:!stroke-[oklch(0.19_0.012_155)]" />
              <span className="text-[17px] font-semibold tracking-[-0.02em] max-[339px]:hidden">{SITE.name}</span>
            </Link>

            <div className="hidden items-center md:flex">
              {links.map((l) => {
                const on = current === l.href;
                return (
                  <a
                    key={l.href}
                    href={l.href}
                    onClick={(e) => handleAnchorClick(e, l.href)}
                    aria-current={on ? "location" : undefined}
                    className={cn(
                      "relative isolate whitespace-nowrap rounded-full px-3.5 py-2 text-[14.5px] font-medium transition-colors duration-200 lg:px-4 lg:text-[15px]",
                      on ? "text-accent" : "text-white/70 hover:text-white",
                    )}
                  >
                    {on && (
                      <motion.span
                        layoutId="nav-pill"
                        transition={{ type: "spring", stiffness: 500, damping: 40 }}
                        className="absolute inset-0 -z-10 rounded-full bg-white/10 ring-1 ring-white/10"
                      />
                    )}
                    {l.label}
                  </a>
                );
              })}
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <ThemeToggle className="hidden size-9 rounded-full border-white/15 bg-transparent text-white/75 shadow-none ring-0 hover:bg-white/10 hover:text-white hover:ring-0 sm:grid" />
              <Link
                href="/login"
                className="hidden h-9 items-center rounded-full px-3.5 text-[14.5px] font-medium text-white/75 transition-colors hover:text-white lg:inline-flex"
              >
                Log in
              </Link>
              <Link
                href="/login"
                className="inline-flex h-10 items-center whitespace-nowrap rounded-full border border-white/20 px-4 text-[14px] font-semibold text-white transition-colors active:bg-white/10 md:hidden"
              >
                Log in
              </Link>
              <Link
                href="/signup"
                className="hidden h-9 items-center whitespace-nowrap rounded-full bg-accent px-3.5 md:inline-flex text-[13.5px] font-semibold text-accent-fg transition-[filter,transform] duration-200 hover:brightness-110 active:scale-[0.98] sm:px-5 sm:text-[14px]"
              >
                Get started
              </Link>
              <button
                ref={triggerRef}
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                aria-expanded={menuOpen}
                aria-controls="mobile-landing-nav"
                aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
                className="grid size-10 shrink-0 place-items-center rounded-full border border-white/15 text-white transition-colors hover:bg-white/10 md:hidden"
              >
                {menuOpen ? <X size={17} weight="bold" /> : <List size={17} weight="bold" />}
              </button>
            </div>
          </nav>
        </div>
      </header>

      {mounted &&
        createPortal(
          <AnimatePresence>
            {menuOpen && (
              <div className="landing fixed inset-0 z-[60] bg-transparent md:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
                <motion.div
                  className="absolute inset-0 bg-black/55 backdrop-blur-[3px]"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={closeMenu}
                />
                {/* The same charcoal as the nav tab: the menu drops from the top edge like the tab opening up */}
                <motion.div
                  ref={drawerRef}
                  id="mobile-landing-nav"
                  tabIndex={-1}
                  initial={{ opacity: 0, y: -24 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -16 }}
                  transition={{ type: "spring", stiffness: 380, damping: 34 }}
                  className="absolute inset-x-0 top-0 flex max-h-[100dvh] flex-col overflow-y-auto overscroll-contain rounded-b-[28px] bg-[oklch(0.19_0.012_155)] px-5 pb-6 pt-3 text-white shadow-[0_30px_60px_-20px_rgba(0,0,0,0.6)] outline-none dark:bg-[oklch(0.14_0.01_155)]"
                  style={{ paddingTop: "max(0.75rem, env(safe-area-inset-top))" }}
                >
                  <div className="flex h-12 items-center justify-between">
                    <Link href="/" onClick={closeMenu} className="flex items-center gap-2.5">
                      <LogoMark className="size-8 rounded-[0.6rem] [&_rect]:!fill-white [&_path]:!stroke-[oklch(0.19_0.012_155)]" />
                      <span className="text-[17px] font-semibold tracking-tight">{SITE.name}</span>
                    </Link>
                    <button
                      type="button"
                      onClick={closeMenu}
                      aria-label="Close navigation menu"
                      className="grid size-11 place-items-center rounded-full border border-white/15 text-white transition-colors hover:bg-white/10"
                    >
                      <X size={18} weight="bold" />
                    </button>
                  </div>

                  <nav aria-label="Mobile navigation" className="mt-3 border-t border-white/10 pt-2">
                    {links.map((l, i) => (
                      <motion.a
                        key={l.href}
                        href={l.href}
                        onClick={(e) => handleAnchorClick(e, l.href)}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.06 + i * 0.05, duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                        className="flex min-h-[54px] items-center justify-between rounded-2xl px-2 text-[19px] font-medium tracking-[-0.02em] text-white/90 transition-colors active:bg-white/10"
                      >
                        <span>{l.label}</span>
                        <ArrowRight size={16} className="text-white/40" aria-hidden="true" />
                      </motion.a>
                    ))}
                  </nav>

                  <div className="mt-3 grid grid-cols-[1fr_auto] items-center gap-3 border-t border-white/10 pt-4">
                    <div className="grid grid-cols-2 gap-2.5">
                      <Link
                        href="/login"
                        onClick={closeMenu}
                        className="inline-flex h-12 items-center justify-center rounded-full border border-white/20 px-4 text-[15px] font-semibold text-white transition-colors active:bg-white/10"
                      >
                        Log in
                      </Link>
                      <Link
                        href="/signup"
                        onClick={closeMenu}
                        className="inline-flex h-12 items-center justify-center gap-1.5 rounded-full bg-accent px-4 text-[15px] font-semibold text-accent-fg"
                      >
                        Get started
                      </Link>
                    </div>
                    <ThemeToggle className="size-12 rounded-full border-white/20 bg-transparent text-white/80 shadow-none ring-0 hover:bg-white/10 hover:text-white hover:ring-0" />
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}
