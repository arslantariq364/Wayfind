import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Sparkle } from "@phosphor-icons/react/dist/ssr";
import { Logo } from "@/components/logo";
import { OnboardingWizard } from "@/components/onboarding/wizard";
import { SmartHeader } from "@/components/smart-header";
import { ThemeToggle } from "@/components/theme-toggle";
import { getSession } from "@/lib/session";

export const metadata: Metadata = { title: "Set up your profile · Wayfind" };

export default async function OnboardingPage() {
  const { user, profile } = await getSession();

  return (
    <div className="relative flex min-h-dvh flex-col overflow-x-clip bg-bg text-fg">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-[radial-gradient(ellipse_70%_55%_at_50%_0%,color-mix(in_oklab,var(--accent)_12%,transparent),transparent_75%)]"
      />
      <SmartHeader className="flex h-16 items-center justify-between border-b border-border bg-surface/95 px-4 backdrop-blur-xl sm:px-8">
        <div className="flex items-center gap-4">
          <Logo href={profile?.onboarded ? "/dashboard" : "/"} />
          {profile?.onboarded && (
            <Link
              href="/dashboard"
              className="hidden items-center gap-1.5 rounded-lg border border-border bg-surface-2 px-2.5 py-1 text-xs font-medium text-fg-muted transition-colors hover:text-fg sm:inline-flex"
            >
              <ArrowLeft size={13} /> Return to dashboard
            </Link>
          )}
        </div>
        <div className="flex items-center gap-3 max-sm:gap-2">
          {user ? (
            <form action="/auth/signout" method="post">
              <button className="text-sm font-medium text-fg-muted transition-colors hover:text-fg">
                Sign out
              </button>
            </form>
          ) : (
            <div className="flex items-center gap-3 text-sm max-sm:gap-1">
              <Link href="/login?next=/onboarding" className="whitespace-nowrap font-medium text-fg-muted transition-colors hover:text-fg max-sm:inline-flex max-sm:min-h-10 max-sm:items-center max-sm:px-2">
                Sign in
              </Link>
              <Link
                href="/signup?next=/onboarding"
                className="whitespace-nowrap rounded-xl bg-accent px-3 py-1.5 font-medium text-accent-fg shadow-xs transition-opacity hover:opacity-90 max-sm:py-2.5"
              >
                <span className="max-[380px]:hidden">Create account</span>
                <span className="min-[381px]:hidden">Sign up</span>
              </Link>
            </div>
          )}
          <ThemeToggle />
        </div>
      </SmartHeader>

      {!user && (
        <div className="border-b border-accent/20 bg-accent-soft/40 px-4 py-2">
          <div className="mx-auto flex max-w-[820px] items-center justify-between gap-x-3 gap-y-0.5 text-xs max-sm:flex-col max-sm:items-start">
            <span className="flex items-start gap-1.5 font-medium text-fg sm:items-center">
              <Sparkle size={14} className="mt-px shrink-0 text-accent sm:mt-0" weight="fill" />
              Preview mode — You can test and explore the onboarding flow.
            </span>
            <div className="flex items-center gap-2 whitespace-nowrap max-sm:pl-5">
              <Link href="/login?next=/onboarding" className="font-semibold text-accent-ink hover:underline max-sm:inline-flex max-sm:min-h-9 max-sm:items-center">
                Sign in
              </Link>
              <span className="text-fg-subtle">or</span>
              <Link href="/signup?next=/onboarding" className="font-semibold text-accent-ink hover:underline max-sm:inline-flex max-sm:min-h-9 max-sm:items-center">
                Sign up to save
              </Link>
            </div>
          </div>
        </div>
      )}

      <main className="relative flex flex-1 flex-col px-4 pb-12 pt-5 sm:px-8 sm:pb-16 sm:pt-6 lg:px-12 lg:pt-6">
        {/* The landing page's ground: dot grid and a soft bloom, so the wider canvas never feels empty */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 dot-grid opacity-40 [mask-image:radial-gradient(ellipse_at_50%_25%,black,transparent_72%)]" />
        <div aria-hidden="true" className="pointer-events-none absolute -right-24 top-1/3 size-[30rem] rounded-full bg-accent/10 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -left-24 bottom-0 size-[26rem] rounded-full bg-accent/10 blur-3xl" />
        <div className="relative flex w-full flex-1 flex-col">
          <OnboardingWizard profile={profile} />
        </div>
      </main>
    </div>
  );
}
