import { GRID_COLS } from "@/components/dashboard/card-grid";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="grid gap-8">
      <div className="flex items-center gap-4">
        <Skeleton className="size-12 rounded-2xl" />
        <div className="grid gap-2">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-3.5 w-72" />
        </div>
      </div>
      <Skeleton className="h-10 w-full rounded-xl" />
      <div className="@container">
      <div className={GRID_COLS}>
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="rounded-[1.5rem] border border-border bg-surface p-5">
            <div className="flex gap-3.5">
              <Skeleton className="size-11 rounded-xl" />
              <div className="grid flex-1 gap-2">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-4 w-full" />
              </div>
            </div>
            <div className="mt-4 flex gap-1.5">
              <Skeleton className="h-5 w-20 rounded-full" />
              <Skeleton className="h-5 w-24 rounded-full" />
            </div>
            <Skeleton className="mt-5 h-8 w-full" />
          </div>
        ))}
      </div>
      </div>
    </div>
  );
}
