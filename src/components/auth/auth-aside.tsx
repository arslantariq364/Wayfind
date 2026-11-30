import { AvatarArt } from "@/components/avatar-art";
import { CategoryIcon } from "@/components/category-icon";
import type { AvatarPresetId } from "@/lib/avatars";
import { CATEGORY_META } from "@/lib/categories";
import type { Category } from "@/lib/types";
import { cn } from "@/lib/utils";

// The right half of the auth pages: six student notes scattered across the panel (different heights, slight
// tilts, no rigid columns), each carrying a match-score badge, with category tiles and rings in the gaps so it
// reads as the product (ranked matches), not just quotes. Still: the only motion is a soft one-time fade-in
// (off for reduced motion), so the form keeps the focus. Sample content, desktop only (hidden below lg).

// `avatar` is one of the app's own profile characters, matched to the person (kenji/noah/marcus: men; ava/leila/amara: women).
type Note = { quote: string; name: string; role: string; cat: Category; avatar: AvatarPresetId; score: number; pos: string };

const NOTES: Note[] = [
  {
    quote: "Eleven tabs every Sunday became one feed. That is how I found my Mitacs internship.",
    name: "Hamza Mirza",
    role: "Computer Science, NUST",
    cat: "research",
    avatar: "kenji",
    score: 97,
    pos: "left-0 top-0 -rotate-1",
  },
  {
    quote: "I stopped missing deadlines. The hackathon alert came three days before it closed.",
    name: "Sana Iqbal",
    role: "Software Engineering, FAST",
    cat: "hackathons",
    avatar: "ava",
    score: 94,
    pos: "right-0 top-[8%] rotate-1",
  },
  {
    quote: "The scholarships section saved me weeks, with the real deadline right next to each one.",
    name: "Bilal Ahmed",
    role: "Electrical Eng., UET Lahore",
    cat: "scholarships",
    avatar: "noah",
    score: 89,
    pos: "left-0 top-[34%] rotate-1 2xl:left-[9%]",
  },
  {
    quote: "Uploaded my resume and had a ranked list in a minute.",
    name: "Areeba Khan",
    role: "Computer Science, IBA",
    cat: "internships",
    avatar: "leila",
    score: 92,
    pos: "right-0 top-[40%] -rotate-1 2xl:right-[8%]",
  },
  {
    quote: "Courses ranked for my skills, not a random list of everything free.",
    name: "Usman Raza",
    role: "Software Eng., COMSATS",
    cat: "courses",
    avatar: "marcus",
    score: 86,
    pos: "left-0 top-[68%] -rotate-1 2xl:left-[2%]",
  },
  {
    quote: "Contest reminders in one place. No more missed rounds.",
    name: "Zainab Farooq",
    role: "Artificial Intelligence, GIKI",
    cat: "competitions",
    avatar: "amara",
    score: 91,
    pos: "right-0 top-[72%] rotate-1 2xl:right-[1%]",
  },
];

// Category tiles that sit in the gaps between cards (wide screens only, where the gaps exist).
const TILES: { cat: Category; pos: string; size: number; r: number }[] = [
  { cat: "hackathons", pos: "left-[46%] top-[20%]", size: 52, r: 8 },
  { cat: "scholarships", pos: "left-[47.5%] top-[56%]", size: 46, r: -7 },
  { cat: "jobs", pos: "left-[44%] top-[88%] ", size: 50, r: 6 },
];

function NoteCard({ n, delay }: { n: Note; delay: number }) {
  return (
    <li
      className={cn(
        "wf-fade-in absolute w-[47%] rounded-[1.4rem] border border-border bg-surface p-5 shadow-soft 2xl:w-[18rem] [@media(max-height:800px)]:p-4",
        n.pos,
      )}
      style={{ animationDelay: `${delay}ms` }}
    >
      {/* The product's own signal: how well this matched */}
      <span className="absolute -top-3 right-4 inline-flex h-7 items-center gap-1 rounded-full bg-accent px-2.5 text-[12.5px] font-semibold tabular-nums text-accent-fg shadow-[0_8px_18px_-8px_var(--accent)]">
        {n.score}% match
      </span>
      <div className="flex items-center gap-3">
        <span className="relative shrink-0">
          <AvatarArt
            preset={n.avatar}
            title={`${n.name}'s avatar`}
            className="size-11 rounded-full ring-1 ring-black/10 dark:ring-white/10"
          />
          <span
            title={CATEGORY_META[n.cat].label}
            className="absolute -bottom-1 -right-1 grid size-5 place-items-center rounded-full bg-accent-soft text-accent-ink ring-2 ring-surface"
          >
            <CategoryIcon category={n.cat} className="size-3" />
          </span>
        </span>
        <div className="min-w-0 leading-tight">
          <p className="truncate text-[14.5px] font-semibold">{n.name}</p>
          <p className="mt-0.5 truncate text-[12.5px] text-fg-subtle">{n.role}</p>
        </div>
      </div>
      <p className="mt-4 text-[15px] leading-relaxed tracking-tight [@media(max-height:800px)]:mt-3 [@media(max-height:800px)]:text-[14px]">{n.quote}</p>
    </li>
  );
}

export function AuthAside() {
  return (
    <aside className="relative hidden overflow-hidden bg-bg-subtle xl:sticky xl:top-0 xl:block xl:h-dvh">
      <div className="absolute inset-0 dot-grid opacity-60 [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)]" />
      <div className="absolute -bottom-32 -right-24 size-[28rem] rounded-full bg-accent/15 blur-3xl" />
      <div className="absolute -left-24 -top-32 size-[24rem] rounded-full bg-accent/10 blur-3xl" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 aspect-square w-[96%] -translate-x-1/2 -translate-y-1/2 [mask-image:radial-gradient(closest-side,black_55%,transparent)]"
      >
        {[0.42, 0.68, 1].map((k) => (
          <span
            key={k}
            className="absolute left-1/2 top-1/2 rounded-full border border-border"
            style={{ width: `${k * 100}%`, height: `${k * 100}%`, transform: "translate(-50%, -50%)" }}
          />
        ))}
      </div>

      <div className="relative flex h-full flex-col items-center justify-center px-8 xl:px-14">
        <div className="relative h-[min(42rem,calc(100dvh-9rem))] w-full max-w-[46rem]">
          <ul role="list" aria-label="What students say about Wayfind (sample notes)">
            {NOTES.map((n, i) => (
              <NoteCard key={n.name} n={n} delay={120 + i * 90} />
            ))}
          </ul>
          <div aria-hidden="true" className="pointer-events-none hidden 2xl:block">
            {TILES.map((t) => (
              <span
                key={t.cat}
                className={`absolute grid place-items-center rounded-2xl border border-border bg-surface/85 text-accent-ink shadow-[0_16px_32px_-18px_oklch(0.3_0.05_155/0.4)] dark:text-accent ${t.pos}`}
                style={{ width: t.size, height: t.size, rotate: `${t.r}deg` }}
              >
                <CategoryIcon category={t.cat} className="size-[44%]" />
              </span>
            ))}
          </div>
        </div>
        <p className="mt-3 text-[12px] text-fg-subtle">Sample student notes, for illustration.</p>
      </div>
    </aside>
  );
}
