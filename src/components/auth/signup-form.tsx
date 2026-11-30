"use client";

import { EnvelopeSimple } from "@phosphor-icons/react";
import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Check } from "@phosphor-icons/react";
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

export function SignupForm() {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [pwLen, setPwLen] = useState(0);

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
    const f = new FormData(formEl);
    const name = String(f.get("name") ?? "").trim();
    const email = String(f.get("email") ?? "").trim();
    const password = String(f.get("password") ?? "");
    const errs: Record<string, string> = {};
    if (!name) errs.name = "Enter your full name.";
    if (!email) errs.email = "Enter your email address.";
    else if (!EMAIL_RE.test(email)) errs.email = "Enter a valid email address.";
    if (!password) errs.password = "Create a password with at least 8 characters.";
    else if (password.length < 8) errs.password = "Use at least 8 characters.";

    setErrors(errs);
    if (Object.keys(errs).length) {
      focusFirstProblem(formEl, Object.keys(errs), false);
      return;
    }

    setLoading(true);
    let redirecting = false;
    try {
      const { data, error } = await createClient().auth.signUp({
        email,
        password,
        options: {
          data: { full_name: name },
          emailRedirectTo: `${window.location.origin}/auth/callback?next=/onboarding`,
        },
      });
      if (error) {
        setErrors({ form: friendlyAuthError(error, "signup") });
        focusFirstProblem(formEl, [], true);
        return;
      }
      if (data.session) {
        redirecting = true;
        window.location.replace("/onboarding");
      } else {
        setSentTo(email);
      }
    } catch (err) {
      setErrors({ form: friendlyAuthError(err, "signup") });
      focusFirstProblem(formEl, [], true);
    } finally {
      if (!redirecting) setLoading(false);
    }
  };

  if (sentTo) {
    return (
      <div className="rounded-2xl border border-border bg-surface p-6 text-center" role="status">
        <span className="mx-auto grid size-12 place-items-center rounded-full bg-accent-soft text-accent-ink">
          <EnvelopeSimple size={22} />
        </span>
        <h2 className="mt-4 font-semibold">Confirm your email</h2>
        <p className="mt-2 text-sm leading-relaxed text-fg-muted">
          We sent a confirmation link to <span className="font-medium text-fg">{sentTo}</span>. Open it to finish setting up your profile.
        </p>
        <p className="mt-4 text-xs text-fg-subtle">
          Already confirmed?{" "}
          <Link href="/login" className="font-medium text-fg underline-offset-4 hover:underline">
            Log in
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-6 [@media(max-height:800px)]:gap-3">
      <OAuthButtons next="/onboarding" />
      <Divider />
      <form onSubmit={onSubmit} className="grid gap-5 [@media(max-height:800px)]:gap-3 md:grid-cols-2 md:[&>*:nth-child(n+3)]:col-span-2" noValidate aria-busy={loading}>
        <Field label="Full name" htmlFor="name" error={errors.name}>
          <Input
            id="name"
            name="name"
            autoComplete="name"
            autoCapitalize="words"
            required
            placeholder="Ayesha Siddiqui"
            aria-invalid={!!errors.name}
            onChange={() => clearFieldError("name")}
          />
        </Field>
        <Field label="Email" htmlFor="email" error={errors.email}>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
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
        <Field label="Password" htmlFor="password" error={errors.password} hint="Use 8 or more characters; longer is better.">
          <PasswordInput
            id="password"
            name="password"
            autoComplete="new-password"
            placeholder="Create a password"
            required
            minLength={8}
            aria-invalid={!!errors.password}
            onChange={(e) => {
              setPwLen(e.currentTarget.value.length);
              clearFieldError("password");
            }}
          />
        </Field>
        {pwLen > 0 && (
          <div className="-mt-2 flex items-center gap-3" aria-hidden="true">
            <div className="flex flex-1 gap-1.5">
              {[8, 10, 12, 14].map((n) => (
                <span key={n} className={`h-1 flex-1 rounded-full transition-colors duration-300 ${pwLen >= n ? "bg-accent" : "bg-border"}`} />
              ))}
            </div>
            <span className="w-24 text-right text-[12px] text-fg-muted">
              {pwLen >= 14 ? "Great length" : pwLen >= 12 ? "Good length" : pwLen >= 10 ? "Okay length" : pwLen >= 8 ? "Minimum length" : "Too short"}
            </span>
          </div>
        )}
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
          className="h-[3.25rem] rounded-full text-[16px] shadow-[0_14px_28px_-14px_var(--accent)] [@media(max-height:800px)]:h-12"
        >
          {loading ? "Creating account…" : "Create account"}
          {!loading && <ArrowRight size={16} weight="bold" />}
        </Button>
        <ul className="flex flex-wrap justify-center gap-x-5 gap-y-1 text-[13px] text-fg-muted [@media(max-height:960px)]:hidden">
          {["Resume never stored", "Alerts only for strong matches"].map((t) => (
            <li key={t} className="inline-flex items-center gap-1.5">
              <Check size={14} weight="bold" className="text-accent-ink dark:text-accent" aria-hidden="true" />
              {t}
            </li>
          ))}
        </ul>
        <p className="text-center text-[13px] leading-relaxed text-fg-muted max-lg:text-[14px]">
          By creating an account you agree to our{" "}
          <Link href="/terms" className="rounded font-medium text-fg underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
            Terms
          </Link>{" "}
          and{" "}
          <Link href="/privacy" className="rounded font-medium text-fg underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
            Privacy Policy
          </Link>
          .
        </p>
      </form>
    </div>
  );
}
