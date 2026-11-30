import { forwardRef } from "react";
import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "ghost" | "outline" | "accent" | "danger";
type Size = "sm" | "md" | "lg" | "icon";

const variants: Record<Variant, string> = {
  primary: "bg-fg text-bg hover:opacity-90 shadow-2xs font-semibold",
  accent: "bg-accent text-accent-fg hover:brightness-105 shadow-2xs font-semibold",
  secondary: "bg-surface-2 text-fg hover:bg-border/60 font-medium",
  outline: "border border-border/80 bg-surface text-fg hover:border-accent/40 hover:bg-surface-2 font-medium",
  ghost: "text-fg-muted hover:bg-surface-2 hover:text-fg font-medium",
  danger: "bg-danger text-white hover:brightness-110 shadow-2xs font-semibold",
};

const sizes: Record<Size, string> = {
  sm: "h-8 px-3 text-[13px] gap-1.5 rounded-lg",
  md: "h-10 px-4 text-sm gap-2 rounded-xl",
  lg: "h-12 px-6 text-[15px] gap-2 rounded-2xl",
  icon: "size-9 rounded-xl",
};

export function buttonClass(variant: Variant = "primary", size: Size = "md", className?: string) {
  return cn(
    "inline-flex select-none items-center justify-center whitespace-nowrap font-medium transition-[background-color,border-color,color,transform,filter] duration-200 ease-out-expo active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50",
    variants[variant],
    sizes[size],
    className,
  );
}

export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", loading, className, children, disabled, ...props },
  ref,
) {
  return (
    <button ref={ref} className={buttonClass(variant, size, className)} disabled={disabled || loading} {...props}>
      {loading && (
        <span className="size-3.5 animate-spin rounded-full border-[1.5px] border-current border-r-transparent" aria-hidden />
      )}
      {children}
    </button>
  );
});
