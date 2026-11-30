// Sources: a logo cloud in three slow, edge-faded marquee rows (alternating direction,
// slowing on hover), between soft hairlines, over a faint glow. Rows: live feeds that
// refresh on a schedule, scholarships, and research / programmes / learning / contests.
// Monochrome logos are painted in the text colour so they follow the theme; sources
// without a public logo get a monogram tile.
// Live sources that need an API key (CLIST, Kaggle) are listed only when configured.

import { Reveal } from "@/components/landing/reveal";
import { CONTAINER } from "@/components/landing/section-heading";
import { InfiniteSlider } from "@/components/ui/infinite-slider";

type Source = { name: string; href: string; logo?: string; short?: string };

const LIVE: Source[] = [
  { name: "Devpost", href: "https://devpost.com/hackathons", logo: "/logos/devpost.svg" },
  { name: "MLH", href: "https://mlh.io", logo: "/logos/majorleaguehacking.svg" },
  { name: "Google Developer Groups", href: "https://gdg.community.dev", logo: "/logos/google.svg" },
  { name: "Unstop", href: "https://unstop.com/hackathons" },
  { name: "Codeforces", href: "https://codeforces.com/contests", logo: "/logos/codeforces.svg" },
  { name: "Microsoft Learn", href: "https://learn.microsoft.com/training/", short: "ML" },
  { name: "Remotive", href: "https://remotive.com" },
  { name: "Arbeitnow", href: "https://www.arbeitnow.com" },
];

const SCHOLARSHIPS: Source[] = [
  { name: "Fulbright", href: "https://foreign.fulbrightonline.org" },
  { name: "Chevening", href: "https://www.chevening.org" },
  { name: "DAAD", href: "https://www.daad.de/en/" },
  { name: "Erasmus Mundus", href: "https://www.eacea.ec.europa.eu/scholarships/erasmus-mundus-catalogue_en", short: "EM" },
  { name: "Gates Cambridge", href: "https://www.gatescambridge.org", short: "GC" },
  { name: "Rhodes Trust", href: "https://www.rhodeshouse.ox.ac.uk", short: "RT" },
  { name: "Knight-Hennessy Scholars", href: "https://knight-hennessy.stanford.edu", short: "KH" },
  { name: "Study in Japan (MEXT)", href: "https://www.studyinjapan.go.jp/en/", short: "JP" },
  { name: "Commonwealth Scholarships", href: "https://cscuk.fcdo.gov.uk", short: "CS" },
  { name: "Study in Korea (GKS)", href: "https://www.studyinkorea.go.kr", short: "KR" },
  { name: "Campus China (CSC)", href: "https://www.campuschina.org", short: "CN" },
  { name: "Aga Khan Foundation", href: "https://the.akdn/en/how-we-work/our-agencies/aga-khan-foundation", short: "AK" },
  { name: "HEC Pakistan", href: "https://www.hec.gov.pk/english/scholarshipsgrants/", short: "HE" },
  { name: "Australia Awards Pakistan", href: "https://www.australiaawardspakistan.org", short: "AU" },
  { name: "Stipendium Hungaricum", href: "https://stipendiumhungaricum.hu", short: "SH" },
  { name: "Türkiye Bursları", href: "https://www.turkiyeburslari.gov.tr", short: "TB" },
];

const PROGRAMMES: Source[] = [
  { name: "Build Your Future with Google", href: "https://buildyourfuture.withgoogle.com", logo: "/logos/google.svg" },
  { name: "Mitacs", href: "https://www.mitacs.ca/our-programs/globalink-research-internship-students/" },
  { name: "Caltech SURF", href: "https://sfp.caltech.edu", short: "CT" },
  { name: "CERN Careers", href: "https://careers.cern", short: "CE" },
  { name: "EPFL", href: "https://www.epfl.ch/education/" },
  { name: "Microsoft", href: "https://careers.microsoft.com/students", short: "MS" },
  { name: "Google", href: "https://www.google.com/about/careers/applications/students/", logo: "/logos/google.svg" },
  { name: "OIST", href: "https://admissions.oist.jp" },
  { name: "KAUST", href: "https://admissions.kaust.edu.sa" },
  { name: "Google Summer of Code", href: "https://summerofcode.withgoogle.com", logo: "/logos/google.svg" },
  { name: "Outreachy", href: "https://www.outreachy.org" },
  { name: "LFX Mentorship", href: "https://mentorship.lfx.linuxfoundation.org", logo: "/logos/linuxfoundation.svg" },
];

const LEARNING: Source[] = [
  { name: "CS50", href: "https://cs50.harvard.edu" },
  { name: "freeCodeCamp", href: "https://www.freecodecamp.org", logo: "/logos/freecodecamp.svg" },
  { name: "The Odin Project", href: "https://www.theodinproject.com", logo: "/logos/theodinproject.svg" },
  { name: "fast.ai", href: "https://course.fast.ai", short: "fa" },
  { name: "Hugging Face", href: "https://huggingface.co/learn", logo: "/logos/huggingface.svg" },
  { name: "MIT OpenCourseWare", href: "https://ocw.mit.edu", short: "MIT" },
  { name: "Google Developers", href: "https://developers.google.com", logo: "/logos/google.svg" },
  { name: "AWS Skill Builder", href: "https://skillbuilder.aws", logo: "/logos/amazonwebservices.svg" },
  { name: "Coursera", href: "https://www.coursera.org", logo: "/logos/coursera.svg" },
  { name: "PIAIC", href: "https://www.piaic.org" },
  { name: "NAVTTC", href: "https://navttc.gov.pk" },
  { name: "e-Rozgaar", href: "https://erozgaar.pitb.gov.pk", short: "eR" },
  { name: "ICPC", href: "https://icpc.global" },
  { name: "picoCTF", href: "https://picoctf.org", short: "pC" },
  { name: "SOFTEC", href: "https://softecnu.org", short: "SO" },
];

/** API-key sources count only once their keys are configured on the server. */
function liveSources(): Source[] {
  const out = [...LIVE];
  if (process.env.CLIST_USERNAME && process.env.CLIST_API_KEY) {
    out.splice(5, 0, { name: "CLIST", href: "https://clist.by" });
  }
  if (process.env.KAGGLE_API_TOKEN || (process.env.KAGGLE_USERNAME && process.env.KAGGLE_KEY)) {
    out.splice(6, 0, { name: "Kaggle", href: "https://www.kaggle.com/competitions", logo: "/logos/kaggle.svg" });
  }
  return out;
}

function monogram(s: Source) {
  if (s.short) return s.short;
  const words = s.name.replace(/\(.*?\)/g, "").trim().split(/\s+/);
  return words.length === 1 ? words[0].slice(0, 2) : (words[0][0] + words[1][0]).toUpperCase();
}

function SourceMark({ s, live }: { s: Source; live?: boolean }) {
  return (
    <a
      href={s.href}
      target="_blank"
      rel="noopener noreferrer"
      className="group flex shrink-0 select-none items-center gap-2.5 text-fg-muted transition-colors duration-300 hover:text-fg max-lg:py-2.5"
    >
      {s.logo ? (
        <span
          aria-hidden="true"
          className="size-5 bg-current md:size-[22px]"
          style={{
            maskImage: `url(${s.logo})`,
            WebkitMaskImage: `url(${s.logo})`,
            maskSize: "contain",
            WebkitMaskSize: "contain",
            maskRepeat: "no-repeat",
            WebkitMaskRepeat: "no-repeat",
            maskPosition: "center",
          }}
        />
      ) : (
        <span
          aria-hidden="true"
          className="grid h-6 min-w-6 place-items-center rounded-md bg-surface-2 px-1 text-[10px] font-bold tracking-tight text-fg ring-1 ring-border transition-colors group-hover:bg-accent-soft group-hover:text-accent-ink"
        >
          {monogram(s)}
        </span>
      )}
      <span className="whitespace-nowrap text-[15px] font-semibold tracking-tight md:text-base">{s.name}</span>
      {live && <span aria-label="live" className="size-1.5 rounded-full bg-accent shadow-[0_0_0_3px_var(--accent-soft)]" />}
    </a>
  );
}

function Hairline({ narrow = false }: { narrow?: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={`mx-auto h-px w-full bg-border [mask-image:linear-gradient(to_right,transparent,black,transparent)] ${narrow ? "max-w-sm" : "max-w-full"}`}
    />
  );
}

function Row({ label, items, reverse, live, speed }: { label: string; items: Source[]; reverse?: boolean; live?: boolean; speed: number }) {
  return (
    // min-w-0: the marquee track is thousands of px wide; without it the grid item stretches to fit it.
    <div className="min-w-0">
      <p className="mb-0.5 text-center text-[11px] max-lg:text-xs font-medium uppercase tracking-[0.16em] text-fg-subtle">{label}</p>
      <div className="overflow-hidden py-3 [mask-image:linear-gradient(to_right,transparent,black_10%,black_90%,transparent)]">
        <InfiniteSlider gap={44} reverse={reverse} speed={speed} speedOnHover={14}>
          {items.map((s) => (
            <SourceMark key={s.name} s={s} live={live} />
          ))}
        </InfiniteSlider>
      </div>
    </div>
  );
}

export function SourcesSection() {
  const live = liveSources();
  const official = [...SCHOLARSHIPS, ...PROGRAMMES, ...LEARNING];
  const total = live.length + official.length;

  return (
    <section
      id="sources"
      aria-labelledby="sources-title"
      className="relative isolate scroll-mt-20 overflow-hidden border-t border-border pb-14 pt-16 md:pb-16 md:pt-20"
    >
      {/* faint glow from above, like light falling on the logos */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-1/3 left-1/2 -z-10 h-[110vmin] w-[110vmin] -translate-x-1/2 rounded-b-full bg-[radial-gradient(ellipse_at_center,var(--accent-soft),transparent_55%)] opacity-80 blur-[30px]"
      />

      <div className="mx-auto flex max-w-4xl flex-col items-center px-5 text-center sm:px-8 lg:px-0">
        <Reveal>
          <span className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-xs font-medium tracking-wide text-fg-muted shadow-[0_1px_2px_oklch(0.2_0.01_260/0.04)]">
            <span className="size-1.5 rounded-full bg-accent" />
            Sources
          </span>
        </Reveal>
        <Reveal delay={0.06}>
          <h2 id="sources-title" className="mt-3.5 text-balance text-[1.4rem] font-semibold leading-[1.15] tracking-tighter sm:text-2xl md:text-4xl">
            <span className="text-fg-muted">Pulling from {total} sources.</span>
            <br />
            <span>Live feeds and official programmes.</span>
          </h2>
        </Reveal>
        <Reveal delay={0.12}>
          <p className="mx-auto mt-3.5 max-w-2xl text-pretty text-[15px] leading-relaxed text-fg-muted sm:text-base md:text-[17px]">
            {`${live.length} live feeds refresh automatically once a day (09:30 UTC). The other ${official.length} are official scholarship, research and learning pages we check by hand.`}
          </p>
        </Reveal>
      </div>

      <div className={`${CONTAINER} mt-6 md:mt-8`}>
        <Hairline narrow />
        <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-4">
          <Row label="Live feeds" items={live} live speed={38} reverse />
          <Hairline />
          <Row label="Scholarships" items={SCHOLARSHIPS} speed={32} />
          <Hairline />
          <Row label="Research, programmes, learning & contests" items={[...PROGRAMMES, ...LEARNING]} speed={36} reverse />
        </div>
        <div className="mt-4">
          <Hairline />
        </div>
      </div>
    </section>
  );
}
