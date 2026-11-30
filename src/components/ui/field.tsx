import { cloneElement, forwardRef, isValidElement } from "react";
import { cn } from "@/lib/utils";

const base =
  "w-full rounded-xl border border-border bg-surface px-3.5 text-sm max-lg:text-base text-fg placeholder:text-fg-subtle transition-[border-color,box-shadow] duration-200 hover:border-border-strong focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15 disabled:opacity-60 aria-[invalid=true]:border-danger max-lg:scroll-mb-28";

export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...props },
  ref,
) {
  return <input ref={ref} className={cn(base, "h-10", className)} {...props} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, ...props }, ref) {
    return <textarea ref={ref} className={cn(base, "min-h-24 py-2.5 leading-relaxed", className)} {...props} />;
  },
);

export const Select = forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(function Select(
  { className, ...props },
  ref,
) {
  return <select ref={ref} className={cn(base, "h-10 appearance-none pr-8", className)} {...props} />;
});

export function Field({
  label,
  htmlFor,
  hint,
  error,
  children,
  className,
  labelAction,
}: {
  label: string;
  htmlFor?: string;
  hint?: string;
  error?: string | null;
  children: React.ReactNode;
  className?: string;
  /** Sits on the label row, right-aligned (e.g. "Forgot password?"). */
  labelAction?: React.ReactNode;
}) {
  const labelEl = (
    <label htmlFor={htmlFor} className="text-[13px] font-medium text-fg">
      {label}
    </label>
  );
  return (
    <div className={cn("grid content-start gap-2", className)}>
      {labelAction ? (
        <div className="flex items-center justify-between gap-3">
          {labelEl}
          {labelAction}
        </div>
      ) : (
        labelEl
      )}
      {htmlFor && (error || hint) && isValidElement<{ "aria-describedby"?: string }>(children)
        ? cloneElement(children, { "aria-describedby": `${htmlFor}-msg` })
        : children}
      {error ? (
        <p id={htmlFor ? `${htmlFor}-msg` : undefined} className="text-xs text-danger dark:text-[oklch(0.78_0.14_25)]" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p id={htmlFor ? `${htmlFor}-msg` : undefined} className="text-xs text-fg-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
