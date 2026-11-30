import Link from "next/link";
import { SITE } from "@/lib/site";
import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-7", className)} aria-hidden>
      <rect width="32" height="32" rx="9" className="fill-fg" />
      <path d="M8 11.5 12 22l4-8 4 8 4-10.5" fill="none" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="stroke-bg" />
      <circle cx="24" cy="9" r="2.4" className="fill-accent" />
    </svg>
  );
}

export function Logo({ href = "/", className }: { href?: string; className?: string }) {
  return (
    <Link href={href} className={cn("flex items-center gap-2 font-semibold tracking-tight max-lg:-my-2 max-lg:py-2", className)}>
      <LogoMark />
      <span className="text-[17px]">{SITE.name}</span>
    </Link>
  );
}
