"use client";

import { ArrowRight } from "@phosphor-icons/react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { PasswordInput } from "./password-input";
import { friendlyAuthError } from "@/lib/auth-errors";
import { createClient } from "@/lib/supabase/client";
import { Divider, OAuthButtons } from "./oauth-buttons";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** After a failed submit, put the cursor in the first field that needs fixing (WCAG 3.3.1) or on the error. */
function focusFirstProblem(form: HTMLFormElement, keys: string[], hasFormError: boolean) {
  requestAnimationFrame(() => {
    const first = keys.find((k) => form.elements.namedItem(k));
    if (first) (form.elements.namedItem(first) as HTMLElement | null)?.focus();
    else if (hasFormError) document.getElementById("auth-form-error")?.focus();
  });
}

export function LoginForm() {
  const params = useSearchParams();
  const rawNext = params.get("next");
  const next =
    rawNext && rawNext.startsWith("/") && !rawNext.startsWith("//") && rawNext !== "/"
      ? rawNext
      : "/dashboard";
  const initialQueryError = params.get("error");
  const [errors, setErrors] = useState<Record<string, string>>((): Record<string, string> =>
    initialQueryError ? { form: friendlyAuthError(initialQueryError, "login") } : {},
  );
  const [loading, setLoading] = useState(false);
  const [resetting, setResetting] = useState(false);

  const clearFieldError = (key: string) => {
    setErrors((prev) => {
      if (!prev[key] && !prev.form) return prev;
      const copy = { ...prev };
      delete copy[key];
      delete copy.form;
      return copy;
    });
  };

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formEl = e.currentTarget;
    const form = new FormData(formEl);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");

    const errs: Record<string, string> = {};
    if (!email) errs.email = "Enter your email address.";
    else if (!EMAIL_RE.test(email)) errs.email = "Enter a valid email address.";
    if (!password) errs.password = "Enter your password.";

    setErrors(errs);
    if (Object.keys(errs).length) {
      focusFirstProblem(formEl, Object.keys(errs), false);
      return;
    }

    setLoading(true);
    let succeeded = false;
    try {
      const { error } = await createClient().auth.signInWithPassword({ email, password });
      if (error) {
        setErrors({ form: friendlyAuthError(error, "login") });
        focusFirstProblem(formEl, [], true);
        return;
      }
      succeeded = true;
      window.location.replace(next);
    } catch (err) {
      setErrors({ form: friendlyAuthError(err, "login") });
      focusFirstProblem(formEl, [], true);
    } finally {
      if (!succeeded) setLoading(false);
    }
  };

  const onReset = async () => {
    const email = (document.getElementById("email") as HTMLInputElement | null)?.value.trim() ?? "";
    if (!email) {
      setErrors({ email: "Enter your email address above first, then click Forgot password." });
      document.getElementById("email")?.focus();
      return;
    }
    if (!EMAIL_RE.test(email)) {
      setErrors({ email: "Enter a valid email address to receive a reset link." });
      document.getElementById("email")?.focus();
      return;
    }

    setErrors({});
    setResetting(true);
    try {
      const { error } = await createClient().auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/auth/callback?next=/dashboard/profile`,
      });
      if (error) {
        setErrors({ form: friendlyAuthError(error, "reset") });
      } else {
        toast.success("If an account exists for that email, a reset link is on its way.");
      }
    } catch (err) {
      setErrors({ form: friendlyAuthError(err, "reset") });
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="grid gap-6 [@media(max-height:800px)]:gap-3">
      <OAuthButtons next={next} />
      <Divider />
      <form onSubmit={onSubmit} className="grid gap-5 [@media(max-height:800px)]:gap-3" noValidate aria-busy={loading}>
        <Field label="Email" htmlFor="email" error={errors.email}>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="username"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            required
            placeholder="you@university.edu"
            aria-invalid={!!errors.email}
            onChange={() => clearFieldError("email")}
            onBlur={(e) => {
              const v = e.currentTarget.value.trim();
              if (v && !EMAIL_RE.test(v)) setErrors((p) => ({ ...p, email: "Enter a valid email address." }));
            }}
          />
        </Field>
        <Field
          label="Password"
          htmlFor="password"
          error={errors.password}
          labelAction={
            <button
            type="button"
            onClick={onReset}
            disabled={resetting || loading}
            className="rounded px-1 py-2 text-[13px] max-lg:-my-1.5 max-lg:inline-flex max-lg:min-h-11 max-lg:items-center max-lg:text-[14px] font-medium text-accent-ink underline-offset-4 transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
          >
            {resetting ? "Sending reset link…" : "Forgot password?"}
          </button>
          }
        >
          <PasswordInput
            id="password"
            name="password"
            autoComplete="current-password"
            placeholder="Your password"
            required
            aria-invalid={!!errors.password}
            onChange={() => clearFieldError("password")}
          />
        </Field>
        {errors.form && (
          <p id="auth-form-error" tabIndex={-1} role="alert" className="rounded-xl outline-none border border-danger/30 bg-danger/8 px-3.5 py-2.5 text-[13px] leading-relaxed text-danger max-lg:text-[14px] break-words">
            {errors.form}
          </p>
        )}
        <Button
          type="submit"
          variant="accent"
          size="lg"
          loading={loading}
          disabled={resetting}
          className="h-[3.25rem] rounded-full text-[16px] shadow-[0_14px_28px_-14px_var(--accent)] [@media(max-height:800px)]:h-12"
        >
          {loading ? "Logging in…" : "Log in"}
          {!loading && <ArrowRight size={16} weight="bold" />}
        </Button>
      </form>
      {/* Sign-up is the main way in: a clear, tinted prompt rather than a small text link. */}
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-accent/30 bg-accent-soft/60 p-5 text-center sm:flex-row sm:justify-between sm:text-left">
        <div className="leading-tight">
          <p className="text-[16px] font-semibold">New to Wayfind?</p>
          <p className="mt-1 text-[13.5px] text-fg-muted">Create your free account to get your ranked feed.</p>
        </div>
        <Link
          href="/signup"
          className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full bg-accent px-5 text-[15px] font-semibold text-accent-fg transition-[filter,transform] duration-200 hover:brightness-105 active:scale-[0.98]"
        >
          Create account
          <ArrowRight size={16} weight="bold" />
        </Link>
      </div>
    </div>
  );
}
