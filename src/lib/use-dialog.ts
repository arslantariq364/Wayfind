"use client";

import { useEffect, useRef } from "react";

// Ref-counted body scroll lock so nested dialogs (e.g., LocationMapDialog inside
// InsightSheet) never unlock scrolling while a parent dialog is still open.
let lockCount = 0;
let savedOverflow = "";

function lockBodyScroll() {
  if (lockCount === 0) {
    savedOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }
  lockCount += 1;
}

function unlockBodyScroll() {
  lockCount = Math.max(0, lockCount - 1);
  if (lockCount === 0) {
    document.body.style.overflow = savedOverflow;
  }
}

// Stack of open dialogs so pressing Escape closes only the topmost dialog.
const dialogStack: symbol[] = [];

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "area[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "iframe",
  "[tabindex]:not([tabindex='-1'])",
  "[contenteditable='true']",
].join(",");

function getFocusable(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => !el.hasAttribute("disabled") && el.getAttribute("aria-hidden") !== "true" && el.offsetParent !== null,
  );
}

export type UseDialogOptions = {
  open: boolean;
  onClose: () => void;
  containerRef: React.RefObject<HTMLElement | null>;
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  returnFocusRef?: React.RefObject<HTMLElement | null>;
  lockScroll?: boolean;
  trapFocus?: boolean;
  restoreFocus?: boolean;
};

/**
 * Shared accessibility behavior for dialogs, drawers, and sheets:
 * - locks background scroll safely (ref-counted for nested dialogs)
 * - closes only the topmost dialog on Escape
 * - moves focus inside when opened, traps Tab navigation, and restores focus on close
 */
export function useDialog({
  open,
  onClose,
  containerRef,
  initialFocusRef,
  returnFocusRef,
  lockScroll = true,
  trapFocus = true,
  restoreFocus = true,
}: UseDialogOptions) {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;

    const id = Symbol("dialog");
    dialogStack.push(id);
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const explicitReturnTarget = returnFocusRef?.current ?? null;

    if (lockScroll) lockBodyScroll();

    // Wait a frame so portalled / animated content has mounted before focusing.
    const raf = requestAnimationFrame(() => {
      const container = containerRef.current;
      if (!container) return;
      const target = initialFocusRef?.current ?? getFocusable(container)[0] ?? container;
      if (target && !container.contains(document.activeElement)) {
        target.focus({ preventScroll: true });
      }
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (dialogStack[dialogStack.length - 1] !== id) return;

      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
        return;
      }

      if (e.key === "Tab" && trapFocus && containerRef.current) {
        const focusable = getFocusable(containerRef.current);
        if (focusable.length === 0) {
          e.preventDefault();
          containerRef.current.focus();
          return;
        }
        const first = focusable[0]!;
        const last = focusable[focusable.length - 1]!;
        const active = document.activeElement;

        if (e.shiftKey) {
          if (active === first || !containerRef.current.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (active === last || !containerRef.current.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", onKeyDown);

    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("keydown", onKeyDown);
      const idx = dialogStack.lastIndexOf(id);
      if (idx !== -1) dialogStack.splice(idx, 1);
      if (lockScroll) unlockBodyScroll();
      if (restoreFocus) {
        const target =
          (explicitReturnTarget && document.contains(explicitReturnTarget) ? explicitReturnTarget : null) ??
          (previousFocus && document.contains(previousFocus) ? previousFocus : null);
        target?.focus({ preventScroll: true });
      }
    };
  }, [open, containerRef, initialFocusRef, returnFocusRef, lockScroll, trapFocus, restoreFocus]);
}
