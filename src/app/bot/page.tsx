import { ArrowLeft, CheckCircle, Robot, ShieldCheck } from "@phosphor-icons/react/dist/ssr";
import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { SmartHeader } from "@/components/smart-header";
import { ThemeToggle } from "@/components/theme-toggle";
import { BOT_UA } from "@/lib/sources/polite";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "WayfindBot",
  description: `How ${SITE.name}'s crawler collects public opportunity listings, and how to reach us.`,
};

const BEHAVIORS = [
  "Reads your robots.txt before crawling and never fetches disallowed paths. It honours Crawl-delay.",
  "Waits at least two seconds between requests to the same site.",
  "Stops immediately when it encounters bot protection (a challenge page, 403, or 429) and never tries to bypass it.",
  "Never logs in, solves CAPTCHAs, or collects personal information about people.",
  "Stores factual metadata (title, dates, location, organiser) with a concise summary and links directly back to your page.",
  "Uses official public APIs whenever a site provides one instead of crawling HTML pages.",
];

// Linked from our crawler's User-Agent, so site owners who see it in their logs know who we are.
export default function BotPage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <SmartHeader className="border-b border-border bg-bg/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between gap-3 px-4 sm:px-6">
          <Logo className="max-lg:py-2" />
          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="inline-flex h-9 items-center gap-1.5 max-lg:h-11 rounded-xl border border-border bg-surface px-3 text-sm font-medium text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
            >
              <ArrowLeft size={14} aria-hidden="true" />
              <span>Home</span>
            </Link>
            <ThemeToggle />
          </div>
        </div>
      </SmartHeader>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-6 sm:py-16">
        <div className="rounded-[1.75rem] border border-border bg-surface p-6 shadow-[var(--shadow)] sm:p-10">
          <div className="flex items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent-ink">
              <Robot size={22} weight="duotone" />
            </span>
            <div>
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-accent-ink">Crawler policy</p>
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">WayfindBot</h1>
            </div>
          </div>

          <p className="mt-5 text-[15px] leading-relaxed text-fg-muted">
            {SITE.name} lists internships, jobs, research programs, hackathons, scholarships, courses, coding contests,
            and tech events for students, and links every listing back to its original page. WayfindBot collects public
            listings once a day (scheduled at 09:30 UTC).
          </p>

          <section aria-labelledby="bot-behavior" className="mt-8 border-t border-border pt-7">
            <h2 id="bot-behavior" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
              <ShieldCheck size={18} weight="duotone" className="text-accent-ink" />
              How it behaves
            </h2>
            <ul className="mt-4 grid gap-3">
              {BEHAVIORS.map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-sm leading-relaxed text-fg-muted">
                  <CheckCircle size={16} weight="fill" className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="bot-ua" className="mt-8 border-t border-border pt-7">
            <h2 id="bot-ua" className="text-lg font-semibold tracking-tight">
              User agent
            </h2>
            <p className="mt-2 text-sm text-fg-muted">Requests from WayfindBot identify themselves with this header:</p>
            <pre className="mt-3 overflow-x-auto whitespace-pre-wrap break-all rounded-xl border border-border bg-bg-subtle px-4 py-3 font-mono text-[12.5px] leading-relaxed text-fg">
              {BOT_UA}
            </pre>
          </section>

          <section aria-labelledby="bot-optout" className="mt-8 border-t border-border pt-7">
            <h2 id="bot-optout" className="text-lg font-semibold tracking-tight">
              Opting out
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-fg-muted">
              Add the following rule to your <code className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[12.5px] text-fg">robots.txt</code> and WayfindBot will stop crawling on the next scheduled run. It also respects rules set for <code className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[12.5px] text-fg">*</code>.
            </p>
            <pre className="mt-3 overflow-x-auto rounded-xl border border-border bg-bg-subtle px-4 py-3 font-mono text-[12.5px] leading-relaxed text-fg">
{`User-agent: WayfindBot
Disallow: /`}
            </pre>
          </section>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-6 text-sm">
            <Link
              href="/"
              className="inline-flex h-10 max-lg:h-11 items-center gap-1.5 font-medium text-accent-ink hover:underline"
            >
              <ArrowLeft size={14} aria-hidden="true" /> Back to {SITE.name}
            </Link>
            <Link href="/#contact" className="inline-flex h-10 max-lg:h-11 items-center font-medium text-fg-muted hover:text-fg">
              Contact the team
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
