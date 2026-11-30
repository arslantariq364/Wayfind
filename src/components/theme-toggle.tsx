"use client";

import { Moon, Sun } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";

const subscribe = () => () => {};

export function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  const dark = mounted && resolvedTheme === "dark";

  return (
    <button
      type="button"
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      onClick={() => setTheme(dark ? "light" : "dark")}
      className={cn(
        "relative grid size-10 shrink-0 place-items-center max-lg:size-11 overflow-hidden rounded-xl border border-border/80 bg-bg-subtle/80 text-fg-muted ring-1 ring-border/80 transition-all hover:bg-surface hover:text-fg hover:ring-accent/30 active:scale-95 shadow-2xs",
        className,
      )}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={dark ? "moon" : "sun"}
          initial={{ y: 14, opacity: 0, rotate: -40 }}
          animate={{ y: 0, opacity: 1, rotate: 0 }}
          exit={{ y: -14, opacity: 0, rotate: 40 }}
          transition={{ type: "spring", stiffness: 260, damping: 20 }}
        >
          {dark ? <Moon size={16} weight="bold" /> : <Sun size={16} weight="bold" />}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}
