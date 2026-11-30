import {
  Briefcase,
  Code,
  Flask,
  GraduationCap,
  RocketLaunch,
  BookOpenText,
  CalendarDots,
  Student,
} from "@phosphor-icons/react/dist/ssr";
import type { Icon } from "@phosphor-icons/react";
import type { Category } from "@/lib/types";

export const CATEGORY_ICONS: Record<Category, Icon> = {
  internships: Student,
  jobs: Briefcase,
  research: Flask,
  hackathons: RocketLaunch,
  scholarships: GraduationCap,
  courses: BookOpenText,
  competitions: Code,
  events: CalendarDots,
};

export function CategoryIcon({
  category,
  className,
  weight = "regular",
}: {
  category: Category;
  className?: string;
  weight?: "regular" | "bold" | "duotone" | "fill";
}) {
  const I = CATEGORY_ICONS[category];
  return <I className={className} weight={weight} />;
}
