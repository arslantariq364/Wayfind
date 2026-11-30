import { ArrowRight } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { AuthAside } from "@/components/auth/auth-aside";
import { Logo } from "@/components/logo";
import { SmartHeader } from "@/components/smart-header";
import { ThemeToggle } from "@/components/theme-toggle";
import { Reveal } from "@/components/landing/reveal";

const SHORT = "[@media(max-height:800px)]";
const MID = "[@media(max-height:960px)]";

export function AuthShell({
  title,
  subtitle,
  eyebrow,
  mode,
  children,
}: {
  title: string;
  subtitle: React.ReactNode;
  eyebrow: string;
  /** Which page this is; the header offers the other one. */
  mode: "signup" | "login";
  children: React.ReactNode;
}) {
  // The last word is set in the landing page's serif italic accent, like "ranked for you."
  const words = title.trim().split(" ");
  const tail = words.pop() ?? "";
  const head = words.join(" ");
  return (
    <div className="grid min-h-dvh xl:grid-cols-2">
      <div className="relative isolate flex flex-col overflow-hidden">
        {/* The right half's ground, echoed quietly: a mint wash, a dot grid and a bloom, so the two halves read as one page */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60%_50%_at_20%_0%,color-mix(in_oklab,var(--accent)_9%,transparent),transparent_70%)]" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 dot-grid opacity-40 [mask-image:radial-gradient(ellipse_at_30%_25%,black,transparent_70%)]" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-32 -left-24 -z-10 size-[24rem] rounded-full bg-accent/10 blur-3xl" />

        <SmartHeader className={`flex h-20 items-center justify-between pl-[max(1.25rem,env(safe-area-inset-left))] pr-[max(1.25rem,env(safe-area-inset-right))] max-lg:relative max-lg:[&>a]:py-2 sm:pl-[max(2.5rem,env(safe-area-inset-left))] sm:pr-[max(2.5rem,env(safe-area-inset-right))] lg:px-14 ${MID}:h-16`}>
          <Logo />
          <div className="flex items-center gap-2.5 sm:gap-3">
            <span className="hidden text-[14px] text-fg-muted sm:inline">
              {mode === "signup" ? "Already a member?" : "New here?"}
            </span>
            {mode === "signup" ? (
              <Link
                href="/login"
                className="inline-flex h-11 items-center rounded-full border border-border-strong bg-surface px-4 text-[14px] font-medium transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                Log in
              </Link>
            ) : (
              <Link
                href="/signup"
                className="inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-border-strong bg-surface px-4 text-[14px] font-medium transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <span className="max-[380px]:hidden">Create account</span>
                <span className="min-[381px]:hidden">Sign up</span>
                <ArrowRight size={14} weight="bold" className="max-[380px]:hidden" />
              </Link>
            )}
            <ThemeToggle />
          </div>
        </SmartHeader>

        <div className={`flex flex-1 items-center justify-center pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-0 sm:pl-[max(2.5rem,env(safe-area-inset-left))] sm:pr-[max(2.5rem,env(safe-area-inset-right))] ${SHORT}:pb-[max(0.75rem,env(safe-area-inset-bottom))]`}>
          <Reveal className={`w-full max-w-[36rem] 2xl:max-w-[38rem] ${mode === "signup" ? "md:max-xl:max-w-[42rem]" : "md:max-xl:max-w-[36rem]"}`}>
            <span className={`inline-flex h-7 items-center gap-1.5 rounded-full border border-accent/30 bg-accent-soft px-3 text-[12.5px] font-medium text-accent-ink ${MID}:hidden`}>
              <span className="size-1.5 rounded-full bg-accent" aria-hidden="true" />
              {eyebrow}
            </span>
            <h1 className={`mt-4 text-balance text-[2.15rem] font-medium leading-[1.05] tracking-[-0.04em] sm:text-[2.75rem] lg:text-[3.1rem] ${MID}:mt-0 ${SHORT}:lg:text-[2.4rem]`}>
              {head}
              {head ? " " : ""}
              <span className="font-serif text-[1.1em] font-normal italic leading-none tracking-[-0.02em] text-[oklch(0.66_0.17_152)] dark:text-[oklch(0.85_0.15_152)]">{tail}</span>
            </h1>
            <p className={`mt-3 text-[16px] leading-relaxed text-fg-muted sm:text-[17px] ${SHORT}:text-[15px]`}>{subtitle}</p>
            {/* The form sits on a card (the same recipe as the review cards on the right). Auth-only sizing for the
                shared Field/Input: roomier controls, clearer labels and hints. */}
            <div
              className={`mt-6 rounded-[1.75rem] border border-border bg-surface p-5 shadow-soft sm:p-6 ${SHORT}:mt-4 ${SHORT}:p-4 [&_input]:h-[3.25rem] [&_input]:rounded-2xl [&_input]:border-border-strong [&_input]:bg-bg-subtle [&_input]:px-4 [&_input]:placeholder:text-fg-muted [&_input]:text-[16px] [&_input:focus]:bg-surface [&_label]:text-[14px] [&_label]:font-semibold [&_form_p]:text-[13px] max-lg:[&_form_p]:text-[14px] ${SHORT}:[&_input]:h-11`}
            >
              {children}
            </div>
          </Reveal>
        </div>
      </div>
      <AuthAside />
    </div>
  );
}
