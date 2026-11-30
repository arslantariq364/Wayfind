"use client";

// The sign-up strip that closes the categories section: one compact row. Nothing to decode: a headline, the two
// one-tap sign-ups (Google, GitHub), an email option that goes to the sign-up page, and a link for people
// who already have an account. It follows the colour mode, sits on a soft mint wash with a faint dot
// texture, and rises into place once as it scrolls into view.

import { ArrowRight } from "@phosphor-icons/react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { GitHubBrandIcon, GoogleBrandIcon } from "@/components/auth/oauth-buttons";
import { Reveal } from "@/components/landing/reveal";
import { friendlyAuthError } from "@/lib/auth-errors";
import { createClient } from "@/lib/supabase/client";

type Provider = "google" | "github";

export function SignupStrip({ total }: { total: number | null }) {
  const [loading, setLoading] = useState<Provider | null>(null);

  const continueWith = async (provider: Provider) => {
    setLoading(provider);
    let redirected = false;
    try {
      const { data, error } = await createClient().auth.signInWithOAuth({
        provider,
        options: { redirectTo: `${window.location.origin}/auth/callback?next=/dashboard` },
      });
      if (error) {
        toast.error(friendlyAuthError(error, "oauth"));
        return;
      }
      if (data?.url) redirected = true;
    } catch (err) {
      toast.error(friendlyAuthError(err, "oauth"));
    } finally {
      if (!redirected) setLoading(null);
    }
  };

  return (
    <Reveal className="mx-auto mt-6 w-full max-w-[1120px] px-5 sm:px-8">
      <div
        aria-labelledby="close-title"
        role="group"
        className="relative isolate overflow-hidden rounded-[28px] border border-border bg-surface px-6 py-6 shadow-[0_24px_50px_-34px_oklch(0.3_0.04_155/0.45)] sm:px-9 lg:flex lg:items-center lg:justify-between lg:gap-10 dark:shadow-[0_24px_50px_-34px_rgb(0_0_0/0.7)]"
      >
        {/* A soft mint glow in the corner and a faint dot texture, echoing the carousel above */}
        <div aria-hidden="true" className="pointer-events-none absolute -left-16 -top-20 -z-10 size-64 rounded-full bg-accent-soft blur-3xl" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 opacity-60 [background-image:radial-gradient(var(--band-line)_1px,transparent_1.3px)] [background-size:20px_20px] [mask-image:linear-gradient(to_right,black,transparent_60%)]"
        />
        <div className="text-center lg:text-left">
          <h2 id="close-title" className="text-balance text-[1.45rem] font-semibold leading-[1.1] tracking-[-0.03em] sm:text-[1.9rem]">
            Create your{" "}
            <em className="font-serif text-[1.1em] font-normal italic leading-none tracking-[-0.02em] text-brand">free account.</em>
          </h2>
          <p className="mt-1.5 text-[14.5px] text-fg-muted">
            {total ? `${total.toLocaleString()} listings open right now.` : "Listings open right now."} Free for students.
          </p>
        </div>

        <div className="mt-5 flex flex-col gap-3 sm:flex-row max-lg:justify-center lg:mt-0 lg:shrink-0">
          <div className="grid grid-cols-2 gap-3 sm:w-[19rem]">
            <OAuth provider="google" loading={loading} onClick={continueWith} />
            <OAuth provider="github" loading={loading} onClick={continueWith} />
          </div>
          <Link
            href="/signup"
            className="group inline-flex h-12 items-center justify-center gap-2 rounded-full bg-fg px-6 text-[15px] font-semibold text-bg shadow-[0_12px_28px_-14px_oklch(0.3_0.04_155/0.5)] transition-[transform,opacity] duration-200 hover:opacity-90 active:scale-[0.98] dark:bg-accent dark:text-accent-fg"
          >
            Sign up with email
            <ArrowRight size={16} weight="bold" className="transition-transform group-hover:translate-x-0.5" />
          </Link>
        </div>
      </div>
      <p className="mt-3 text-center text-[13.5px] text-fg-muted">
        Already have an account?{" "}
        <Link href="/login" className="font-semibold text-accent-ink underline-offset-4 hover:underline">
          Log in
        </Link>
      </p>
    </Reveal>
  );
}

function OAuth({ provider, loading, onClick }: { provider: Provider; loading: Provider | null; onClick: (p: Provider) => void }) {
  const label = provider === "google" ? "Google" : "GitHub";
  return (
    <button
      type="button"
      disabled={loading !== null}
      onClick={() => onClick(provider)}
      aria-label={`Continue with ${label}`}
      className="inline-flex h-12 items-center justify-center gap-2.5 rounded-full border border-border-strong bg-surface text-[15px] font-medium text-fg transition-[background-color,border-color,transform] duration-200 hover:border-fg/25 hover:bg-surface-2 active:scale-[0.98] disabled:opacity-60"
    >
      {loading === provider ? (
        <span className="size-4 animate-spin rounded-full border-2 border-fg border-r-transparent" />
      ) : provider === "google" ? (
        <GoogleBrandIcon className="size-5" />
      ) : (
        <GitHubBrandIcon className="size-5" />
      )}
      <span>{label}</span>
    </button>
  );
}
