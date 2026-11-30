"use client";

import { CaretDown, Check, MagnifyingGlass, X } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { CategoryIcon } from "@/components/category-icon";
import { CATEGORY_META, isCategory } from "@/lib/categories";
import type { Category } from "@/lib/types";
import { cn } from "@/lib/utils";

function categoryFromPath(pathname: string | null): Category | null {
  const seg = pathname?.split("/")[2];
  return seg && isCategory(seg) ? seg : null;
}

/**
 * Custom themed category selector (replaces ugly OS-native blue <select> dropdowns).
 */
function CategoryDropdown({
  value,
  options,
  onChange,
}: {
  value: Category;
  options: Category[];
  onChange: (c: Category) => void;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        btnRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className="relative shrink-0">
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={`Search category: ${CATEGORY_META[value].label}`}
        className={cn(
          "inline-flex h-8 max-lg:h-9 max-w-[132px] items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
          open ? "bg-accent-soft text-accent-ink" : "bg-surface text-fg-muted ring-1 ring-border/70 hover:text-fg",
        )}
      >
        <CategoryIcon category={value} className="size-3.5 shrink-0" />
        <span className="truncate">{CATEGORY_META[value].short}</span>
        <CaretDown
          size={11}
          weight="bold"
          aria-hidden="true"
          className={cn("shrink-0 transition-transform duration-200", open && "rotate-180")}
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.ul
            id={menuId}
            role="listbox"
            aria-label="Choose category to search"
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.14 }}
            className="absolute right-0 top-full z-50 mt-2 grid w-48 gap-0.5 rounded-2xl border border-border bg-surface p-1.5 shadow-[0_18px_40px_-14px_oklch(0.15_0.02_260/0.28)] dark:shadow-[0_18px_40px_-14px_rgba(0,0,0,0.75)]"
          >
            {options.map((c) => {
              const selected = c === value;
              return (
                <li key={c} role="option" aria-selected={selected}>
                  <button
                    type="button"
                    onClick={() => {
                      onChange(c);
                      setOpen(false);
                      btnRef.current?.focus();
                    }}
                    className={cn(
                      "flex h-9 max-lg:h-11 w-full items-center gap-2.5 rounded-xl px-2.5 text-left text-xs font-medium transition-colors",
                      selected
                        ? "bg-accent-soft text-accent-ink"
                        : "text-fg-muted hover:bg-surface-2 hover:text-fg",
                    )}
                  >
                    <CategoryIcon category={c} className="size-3.5 shrink-0" />
                    <span className="flex-1 truncate">{CATEGORY_META[c].label}</span>
                    {selected && <Check size={12} weight="bold" aria-hidden="true" className="shrink-0" />}
                  </button>
                </li>
              );
            })}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Global header search input with single clean border and themed category dropdown. */
export function SearchBox({
  allowedCategories,
  className,
  onSearch,
  autoFocus,
  inputId,
}: {
  allowedCategories: Category[];
  className?: string;
  onSearch?: () => void;
  autoFocus?: boolean;
  inputId?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<Category>(() => {
    const fromPath = categoryFromPath(pathname);
    if (fromPath && allowedCategories.includes(fromPath)) return fromPath;
    return allowedCategories[0] ?? "internships";
  });
  const activeCat = allowedCategories.includes(cat) ? cat : (allowedCategories[0] ?? cat);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (autoFocus) {
      const t = requestAnimationFrame(() => inputRef.current?.focus());
      return () => cancelAnimationFrame(t);
    }
  }, [autoFocus]);

  return (
    <form
      role="search"
      aria-label="Search opportunities"
      onSubmit={(e) => {
        e.preventDefault();
        const trimmed = q.trim();
        router.push(trimmed ? `/dashboard/${activeCat}?q=${encodeURIComponent(trimmed)}` : `/dashboard/${activeCat}`);
        onSearch?.();
      }}
      className={cn(
        "flex h-11 min-w-0 flex-1 items-center gap-2 rounded-2xl border border-border bg-bg-subtle pl-3.5 pr-1.5 transition-[border-color,box-shadow] focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/20",
        className,
      )}
    >
      <MagnifyingGlass size={15} className="shrink-0 text-fg-subtle" aria-hidden="true" />
      <input
        ref={inputRef}
        id={inputId}
        type="search"
        data-dashboard-search="true"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search titles, companies, places…"
        className="h-full min-w-0 flex-1 bg-transparent text-sm max-lg:text-base text-fg outline-none placeholder:text-fg-subtle focus-visible:outline-none [&::-webkit-search-cancel-button]:hidden"
        aria-label="Search opportunities"
      />
      {q && (
        <button
          type="button"
          onClick={() => {
            setQ("");
            inputRef.current?.focus();
          }}
          aria-label="Clear search"
          className="grid size-7 max-lg:size-9 shrink-0 place-items-center rounded-lg text-fg-subtle transition-colors hover:bg-surface-2 hover:text-fg"
        >
          <X size={13} weight="bold" />
        </button>
      )}
      <CategoryDropdown value={activeCat} options={allowedCategories} onChange={setCat} />
    </form>
  );
}

/**
 * Flush dashboard top bar (0px top gap):
 * - On category pages (/dashboard/[category]), hides the global header search so users
 *   never see two competing search bars (the page's own <Filters /> search is shown instead).
 * - On other dashboard pages (For you, Saved, Notifications, Profile), provides one clean
 *   search bar: inline on md+, and an in-flow expandable row inside the same header bar on mobile
 *   so it never overlaps page headings or adds extra nested borders.
 */
export function DashboardHeader({
  allowedCategories,
  left,
  right,
}: {
  allowedCategories: Category[];
  left: React.ReactNode;
  right: React.ReactNode;
}) {
  const pathname = usePathname();
  const onCategoryPage = categoryFromPath(pathname) !== null;
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [inputFocused, setInputFocused] = useState(false);
  const headerRef = useRef<HTMLElement>(null);

  // Close mobile search automatically when navigating to a category page.
  const [prevPath, setPrevPath] = useState(pathname);
  if (prevPath !== pathname) {
    setPrevPath(pathname);
    if (mobileSearchOpen) setMobileSearchOpen(false);
  }

  useEffect(() => {
    if (!mobileSearchOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileSearchOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileSearchOpen]);

  return (
    <header
      ref={headerRef}
      onFocusCapture={(e) => {
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
          setInputFocused(true);
        }
      }}
      onBlurCapture={(e) => {
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
          setInputFocused(false);
        }
      }}
      className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur-xl"
    >
      <div className="flex h-16 items-center gap-1.5 px-3 sm:gap-2.5 sm:px-4 lg:px-6">
        {left}

        {!onCategoryPage && (
          <>
            <button
              type="button"
              onClick={() => setMobileSearchOpen((v) => !v)}
              aria-expanded={mobileSearchOpen}
              aria-controls="mobile-header-search"
              aria-label={mobileSearchOpen ? "Close search" : "Search opportunities"}
              className={cn(
                "inline-flex h-10 max-lg:h-11 shrink-0 items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium ring-1 transition-colors active:scale-95 md:hidden",
                mobileSearchOpen
                  ? "bg-accent-soft text-accent-ink ring-accent/40"
                  : "bg-bg-subtle text-fg-muted ring-border hover:text-fg",
              )}
            >
              {mobileSearchOpen ? <X size={16} weight="bold" /> : <MagnifyingGlass size={16} />}
              <span className="hidden sm:inline">Search</span>
            </button>

            <SearchBox allowedCategories={allowedCategories} className="hidden max-w-xl md:flex" />
          </>
        )}

        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">{right}</div>
      </div>

      {/* In-flow mobile search row inside the same header bar: zero double borders, never covers page content */}
      <AnimatePresence initial={false}>
        {!onCategoryPage && mobileSearchOpen && (
          <motion.div
            id="mobile-header-search"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-visible border-t border-border/70 md:hidden"
          >
            <div className="px-3 py-2.5 sm:px-4">
              <SearchBox allowedCategories={allowedCategories} autoFocus onSearch={() => setMobileSearchOpen(false)} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
