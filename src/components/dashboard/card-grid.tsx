import type { CardOpportunity } from "./opportunity-card";
import { OpportunityCard } from "./opportunity-card";
import { cn } from "@/lib/utils";

/**
 * Column count follows the space the grid actually has (a container query), not the window:
 * the sidebar and the home page's side panel take room, so window breakpoints gave cramped
 * 300px cards on laptops and wasted space on wide screens. Cards stay between ~340px and
 * ~520px wide: 1 column on phones, 2 from 704px, 3 from 1056px, 4 from 1408px.
 */
export const GRID_COLS = "grid grid-cols-1 gap-4 @[44rem]:grid-cols-2 @[66rem]:grid-cols-3 @[88rem]:grid-cols-4";

export function CardGrid({
  items,
  saved,
  showCategory,
  className,
}: {
  items: CardOpportunity[];
  saved: Record<string, "saved" | "applied">;
  showCategory?: boolean;
  className?: string;
}) {
  return (
    <div className="@container">
      <div className={cn(GRID_COLS, className)}>
        {items.map((o, i) => (
          <OpportunityCard key={o.id} opp={o} index={i} initialStatus={saved[o.id] ?? null} showCategory={showCategory} />
        ))}
      </div>
    </div>
  );
}
