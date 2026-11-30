"use client";

import { cn } from "@/lib/utils";

/**
 * Permanent sticky header pinned at the top of the viewport.
 * Remains visible at all times during scroll.
 */
export function SmartHeader({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <header
      className={cn(
        "sticky top-0 z-20 transition-colors",
        className,
      )}
    >
      {children}
    </header>
  );
}
