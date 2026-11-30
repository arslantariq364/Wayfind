import { cn } from "@/lib/utils";

export function ScoreRing({ score, size = 44, className }: { score: number; size?: number; className?: string }) {
  const r = (size - 7) / 2;
  const c = 2 * Math.PI * r;
  const isHigh = score >= 70;
  const isMed = score >= 50 && score < 70;
  
  const strokeColor = isHigh 
    ? "stroke-accent" 
    : isMed 
      ? "stroke-warn" 
      : "stroke-fg-subtle";

  const textColor = isHigh
    ? "text-accent-ink"
    : isMed
      ? "text-[color-mix(in_oklch,var(--warn),var(--fg)_35%)]"
      : "text-fg-muted";

  return (
    <div
      title={`${score}% fit score`}
      aria-label={`${score}% match`}
      className={cn(
        "relative grid shrink-0 place-items-center rounded-full transition-transform duration-200 hover:scale-105",
        isHigh && "bg-accent-soft/40 shadow-[0_0_12px_-2px_oklch(0.55_0.185_148/0.25)] ring-1 ring-accent/20",
        !isHigh && "bg-bg-subtle/70 ring-1 ring-border/60",
        className,
      )}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          strokeWidth={3}
          className="fill-none stroke-border/60"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          strokeWidth={3}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.min(100, Math.max(0, score)) / 100)}
          className={cn("fill-none transition-[stroke-dashoffset] duration-700 ease-out-expo", strokeColor)}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span className={cn("font-mono text-[11px] max-lg:text-xs font-bold tracking-tight tabular-nums", textColor)}>
          {score}
        </span>
      </div>
    </div>
  );
}
