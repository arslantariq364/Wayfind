"use client";

import { MotionConfig } from "motion/react";
import { ThemeProvider, useTheme } from "next-themes";
import { Toaster } from "sonner";

function ThemedToaster() {
  const { resolvedTheme } = useTheme();
  return (
    <Toaster
      theme={(resolvedTheme as "light" | "dark") ?? "system"}
      position="bottom-right"
      // On phones sonner centres toasts at the bottom; lift them clear of sticky save/action bars.
      mobileOffset={{ bottom: 96 }}
      toastOptions={{ className: "!rounded-xl !border-border !bg-surface !text-fg !shadow-soft" }}
    />
  );
}

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
        {children}
        <ThemedToaster />
      </ThemeProvider>
    </MotionConfig>
  );
}
