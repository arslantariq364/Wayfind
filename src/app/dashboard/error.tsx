"use client";

import { Button } from "@/components/ui/button";

export default function DashboardError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="grid place-items-center rounded-[2rem] border border-dashed border-border-strong px-6 py-20 text-center">
      <h2 className="font-semibold">Something went wrong loading this page</h2>
      <p className="mt-1.5 max-w-md break-words text-sm text-fg-muted">{error.message || "Please try again."}</p>
      <Button className="mt-5" onClick={reset}>
        Try again
      </Button>
    </div>
  );
}
