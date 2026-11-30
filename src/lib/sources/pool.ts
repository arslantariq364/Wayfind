import type { OpportunityInput } from "../types";

export type SeenUrlStatus = "ok" | "past_or_irrelevant" | "disallowed" | "blocked" | "error";
export type SeenUrlRecord = { url: string; status: SeenUrlStatus };

export type SourceFetchContext = {
  cursor: string | null;
  budgetMs: number;
  deadlineAt: number;
  seenHashes?: ReadonlySet<string>;
};

export type SourceFetchOutput = {
  items: OpportunityInput[];
  nextCursor: string | null;
  partial?: boolean;
  seenUrls?: SeenUrlRecord[];
  skippedReason?: string;
};

export type SourceFetcherFn = (ctx: SourceFetchContext) => Promise<OpportunityInput[] | SourceFetchOutput>;

/** Coerce either a plain OpportunityInput[] or a checkpointed SourceFetchOutput into SourceFetchOutput. */
export function normalizeFetcherOutput(raw: OpportunityInput[] | SourceFetchOutput): SourceFetchOutput {
  if (Array.isArray(raw)) {
    return { items: raw, nextCursor: null, partial: false };
  }
  return {
    items: raw.items,
    nextCursor: raw.nextCursor ?? null,
    partial: Boolean(raw.partial || raw.nextCursor),
    seenUrls: raw.seenUrls,
    skippedReason: raw.skippedReason,
  };
}

/**
 * Execute `items` through a bounded async worker pool, preserving input index order
 * in the returned array.
 */
export async function runWorkerPool<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) return [];
  const cap = Math.max(1, Math.min(20, Math.floor(concurrency || 1)));
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  const runNext = async () => {
    while (nextIndex < items.length) {
      const idx = nextIndex++;
      results[idx] = await worker(items[idx]!, idx);
    }
  };

  await Promise.all(Array.from({ length: Math.min(cap, items.length) }, () => runNext()));
  return results;
}
