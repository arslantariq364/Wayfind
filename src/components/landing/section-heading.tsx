// Shared landing-section heading. No eyebrow chip: the heading carries the section on its own.
// Two layouts: "split" puts the title on the left and the supporting copy in a narrower column on
// the right (desktop), "center" stacks them. One type scale and one spacing rhythm for every section.

import { Reveal } from "@/components/landing/reveal";
import { cn } from "@/lib/utils";

/** Page container shared by every landing section, so edges line up down the page. */
export const CONTAINER = "mx-auto w-full max-w-[1720px] px-5 sm:px-8 lg:px-12 min-[2200px]:max-w-[2100px] min-[3000px]:max-w-[2600px]";

export function SectionHeading({
  id,
  title,
  subtitle,
  className,
  layout = "split",
  display = false,
}: {
  id?: string;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  className?: string;
  layout?: "split" | "center";
  /** Larger, tighter headline for a section that opens a "page" of its own. */
  display?: boolean;
}) {
  const h2 = display
    ? "text-balance text-[2.6rem] font-medium leading-[0.98] tracking-[-0.04em] sm:text-[3.75rem] lg:text-[5rem] xl:text-[5.5rem]"
    : "text-balance text-[2rem] font-semibold leading-[1.08] tracking-[-0.03em] sm:text-[2.5rem] lg:text-[3rem]";
  if (layout === "center") {
    return (
      <div className={cn("mx-auto flex max-w-3xl flex-col items-center text-center", className)}>
        <Reveal>
          <h2 id={id} className={h2}>
            {title}
          </h2>
        </Reveal>
        {subtitle && (
          <Reveal delay={0.06}>
            <p className="mx-auto mt-5 max-w-xl text-pretty text-base leading-relaxed text-fg-muted sm:text-[17px]">{subtitle}</p>
          </Reveal>
        )}
      </div>
    );
  }
  return (
    <div className={cn("grid gap-5 lg:grid-cols-12 lg:items-end lg:gap-10", className)}>
      <Reveal className={display ? "lg:col-span-8" : "lg:col-span-7"}>
        <h2 id={id} className={h2}>
          {title}
        </h2>
      </Reveal>
      {subtitle && (
        <Reveal delay={0.06} className={display ? "lg:col-span-4 lg:pb-3" : "lg:col-span-5 lg:pb-1.5"}>
          <p className="max-w-xl text-pretty text-base leading-relaxed text-fg-muted sm:text-[17px]">{subtitle}</p>
        </Reveal>
      )}
    </div>
  );
}
