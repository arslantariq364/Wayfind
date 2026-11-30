// Site footer in the soft charcoal the nav pill shares: brand with a two-line promise and a call to
// action on the left, three link columns on the right, then the interactive halftone "wayfind" wordmark
// cropped by the page's bottom edge. A notch in its top edge, cut by the page colour, sits under the nav pill so the two
// read as one shape (the Supaste footer). Its height is the window minus the nav strip and gap, so scrolled
// to the end, nav and footer together are exactly one screen.

import { ArrowRight, Heart } from "@phosphor-icons/react/dist/ssr";
import Image from "next/image";
import Link from "next/link";
import { LogoMark } from "@/components/logo";
import HalftoneWordmarkFooter from "@/components/ui/halftone-wordmark-footer";
import { CONTAINER } from "@/components/landing/section-heading";
import { SITE } from "@/lib/site";
import { cn } from "@/lib/utils";

const COLUMNS: { title: string; links: { label: string; href: string }[] }[] = [
  {
    title: "Menu",
    links: [
      { label: "How it works", href: "#how" },
      { label: "Sources", href: "#sources" },
      { label: "Categories", href: "#categories" },
      { label: "FAQ", href: "#faq" },
    ],
  },
  {
    title: "Account",
    links: [
      { label: "Create account", href: "/signup" },
      { label: "Log in", href: "/login" },
      { label: "Contact us", href: "#contact" },
    ],
  },
  {
    title: "Legal",
    links: [
      { label: "Privacy Policy", href: "/privacy" },
      { label: "Terms", href: "/terms" },
    ],
  },
];

const TEAM = [
  { name: "Arif Ali", photo: "/team/arif-ali.webp" },
  { name: "Umair Nawaz", photo: "/team/umair-nawaz.webp" },
  { name: "Arslan Tariq", photo: "/team/arslan-tariq.webp" },
];

export function SiteFooter() {
  const year = new Date().getFullYear();
  return (
    <footer className="relative mt-[2.125rem] flex min-h-[max(36rem,calc(100dvh-6.125rem))] flex-col bg-[oklch(0.19_0.012_155)] text-white dark:bg-[oklch(0.14_0.01_155)] [--ft-bg:oklch(0.19_0.012_155)] [--ft-ink:oklch(0.3_0.014_155)] [--ft-dot:oklch(0.72_0.015_155)] dark:[--ft-bg:oklch(0.14_0.01_155)] dark:[--ft-ink:oklch(0.23_0.012_155)] dark:[--ft-dot:oklch(0.68_0.015_155)]">
      {/* The notch: the page colour dips into the footer's top edge under the nav pill, with rounded corners on
          the tab and on the footer where it meets it, so the nav and footer read as one shape. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-0 z-10 h-9 w-[min(940px,calc(100%-3rem))] -translate-x-1/2 rounded-b-[24px] bg-bg"
      >
        <span className="absolute -left-4 top-0 size-4 [background:radial-gradient(circle_at_0_100%,transparent_16px,var(--bg)_16px)]" />
        <span className="absolute -right-4 top-0 size-4 [background:radial-gradient(circle_at_100%_100%,transparent_16px,var(--bg)_16px)]" />
      </div>
      <div className={cn(CONTAINER, "flex flex-1 flex-col pt-16 lg:pt-[4.5rem]")}>
        <div className="grid gap-8 pb-8 lg:grid-cols-12 lg:gap-10">
          {/* Brand, promise, call to action, credit */}
          <div className="lg:col-span-5">
            <Link href="/" className="inline-flex items-center gap-2.5">
              <LogoMark className="size-9 rounded-[0.65rem] [&_rect]:!fill-white [&_path]:!stroke-[oklch(0.19_0.012_155)]" />
              <span className="text-[18px] font-semibold tracking-tight">{SITE.name}</span>
              <span className="text-[14px] text-white/45">for students</span>
            </Link>
            <p className="mt-5 text-[1.7rem] font-semibold leading-[1.02] tracking-[-0.035em] sm:text-[2.5rem]">
              Find it once.
              <br />
              <em className="font-serif text-[1.1em] font-normal italic leading-none tracking-[-0.02em] text-accent">Never miss it again.</em>
            </p>
            <p className="mt-4 max-w-sm text-pretty text-[14.5px] leading-relaxed text-white/60">
              Internships, hackathons, scholarships, research, courses, contests and events, ranked against your resume.
            </p>
            <Link
              href="/signup"
              className="group mt-5 inline-flex h-11 items-center gap-2 rounded-full bg-accent px-5 text-[14.5px] font-semibold text-accent-fg transition-[filter,transform] hover:brightness-110 active:scale-[0.98]"
            >
              Create your free feed
              <ArrowRight size={15} weight="bold" className="transition-transform group-hover:translate-x-0.5" />
            </Link>
          </div>

          {/* Link columns */}
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:col-span-7 lg:pl-16">
            {COLUMNS.map((col) => (
              <nav key={col.title} aria-label={col.title}>
                <p className="text-[14px] font-medium text-white/45">{col.title}</p>
                <ul className="mt-5 grid gap-3 max-lg:mt-3 max-lg:gap-0">
                  {col.links.map((l) => (
                    <li key={l.label}>
                      {l.href.startsWith("#") ? (
                        <a href={l.href} className="text-[15px] text-white/90 transition-colors hover:text-accent max-lg:inline-block max-lg:py-3">
                          {l.label}
                        </a>
                      ) : (
                        <Link href={l.href} className="text-[15px] text-white/90 transition-colors hover:text-accent max-lg:inline-block max-lg:py-3">
                          {l.label}
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>
        </div>

        <div className="mt-auto flex flex-col gap-3 border-t border-white/10 py-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[13px] text-white/45">© {year} {SITE.name}. Free for students.</p>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[13px]">
            <span className="flex items-center gap-1.5 text-white/45">
              Built with <Heart size={13} weight="fill" className="text-accent" aria-label="love" /> by
            </span>
            <span className="flex -space-x-1.5" aria-hidden="true">
              {TEAM.map((m) => (
                <Image key={m.name} src={m.photo} alt="" width={24} height={24} className="size-6 rounded-full object-cover ring-2 ring-[var(--ft-bg)]" />
              ))}
            </span>
            <span className="font-medium text-white/85">
              {TEAM.slice(0, -1).map((m) => m.name).join(", ")} &amp; {TEAM[TEAM.length - 1].name}
            </span>
          </div>
        </div>
      </div>

      {/* Halftone wordmark: dots that react to the pointer, cropped by the page's bottom edge */}
      <div className={cn(CONTAINER, "pb-0 pt-2")}>
        <HalftoneWordmarkFooter
          bare
          wordmark={SITE.name.toLowerCase()}
          palette={{
            background: "var(--ft-bg)",
            ink: "var(--ft-ink)",
            dot: "var(--ft-dot)",
            warm: "var(--accent)",
          }}
          fontFamily="var(--font-geist-sans)"
          dotGap={5}
          fill={0.62}
          radius={56}
          push={1.6}
          height="clamp(90px, 13vw, 260px)"
          crop={0}
          grain={0}
        />
      </div>
    </footer>
  );
}
