import { cn } from "@/lib/utils";

type Tone = "neutral" | "accent" | "warn" | "danger" | "outline";

const tones: Record<Tone, string> = {
  neutral: "bg-surface-2 text-fg-muted ring-1 ring-border/50",
  accent: "bg-accent-soft text-accent-ink ring-1 ring-accent/25 font-semibold",
  warn: "bg-warn/15 text-[color-mix(in_oklch,var(--warn),var(--fg)_35%)] ring-1 ring-warn/25 font-medium",
  danger: "bg-danger/12 text-danger ring-1 ring-danger/25 font-medium",
  outline: "border border-border/80 text-fg-muted",
};

export function Badge({
  tone = "neutral",
  className,
  children,
}: {
  tone?: Tone;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11.5px] font-medium leading-5 max-lg:max-w-full max-lg:whitespace-normal max-lg:text-xs max-lg:[overflow-wrap:anywhere]",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
