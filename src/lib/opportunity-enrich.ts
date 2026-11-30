import "server-only";
import { extractOpportunityBatchStructure, extractOpportunityStructure, hasGeminiConfigured } from "./gemini";
import {
  buildFallbackStructuredDescription,
  normalizeStructuredPayload,
  serializeStructuredDescription,
  type EnrichableInput,
  type StructuredOpportunityDescription,
} from "./opportunity-schema";
import { mergeFetcherOverGemini } from "./opportunity-trust";

export const DEFAULT_GEMINI_BATCH_SIZE = 10;
const DEFAULT_BATCH_DELAY_MS = 1_500;

export type EnrichedResult = {
  data: StructuredOpportunityDescription;
  descriptionJson: string;
  enrichedTags: string[];
  usedGemini: boolean;
};

function finalizeStructured(
  input: EnrichableInput,
  structured: StructuredOpportunityDescription,
  usedGemini: boolean,
): EnrichedResult {
  let finalData = mergeFetcherOverGemini(input, structured);
  // Guarantee cards always have crisp highlights if Gemini returned fewer than 2.
  if (usedGemini && finalData.highlights.length < 2 && input.details?.points?.length) {
    const merged = [...finalData.highlights];
    for (const pt of input.details.points) {
      if (!merged.some((m) => m.toLowerCase() === pt.toLowerCase())) merged.push(pt);
      if (merged.length >= 4) break;
    }
    finalData = { ...finalData, highlights: merged };
  }

  const enrichedTags = [
    ...new Set(
      [
        ...input.tags,
        ...finalData.requirements.required_skills,
        ...finalData.requirements.preferred_skills,
        ...finalData.classification.domains,
      ]
        .map((t) => t.trim().toLowerCase())
        .filter((t) => t.length >= 2 && t.length <= 45),
    ),
  ].slice(0, 30);

  return {
    data: finalData,
    descriptionJson: serializeStructuredDescription(finalData),
    enrichedTags,
    usedGemini,
  };
}

/**
 * Enriches a single opportunity into our strict fixed-syntax JSON structure.
 */
export async function enrichOpportunity(
  input: EnrichableInput,
  opts: { allowGemini?: boolean } = {},
): Promise<EnrichedResult> {
  const allowGemini = opts.allowGemini ?? true;

  if (allowGemini && hasGeminiConfigured()) {
    try {
      const raw = await extractOpportunityStructure(input);
      const structured = normalizeStructuredPayload(raw, "gemini");
      if (structured) return finalizeStructured(input, structured, true);
    } catch (err) {
      console.warn(`opportunity enrich via Gemini failed for "${input.title.slice(0, 60)}":`, String(err).slice(0, 160));
    }
  }

  return finalizeStructured(input, buildFallbackStructuredDescription(input), false);
}

export type BatchEnrichOptions<T extends EnrichableInput> = {
  /** Number of opportunities packed into ONE Gemini API request (default 10, max 20). */
  batchSize?: number;
  /** Polite pause between sequential Gemini batch requests to stay under free-tier RPM limits. */
  batchDelayMs?: number;
  /** Total time budget across all batches so serverless routes never time out. */
  budgetMs?: number;
  /** Called immediately after each batch completes so rows can be saved progressively to the DB. */
  onBatchComplete?: (batchResults: Array<{ item: T; enriched: EnrichedResult }>, batchIndex: number) => Promise<void>;
};

export type BatchEnrichSummary<T extends EnrichableInput> = {
  results: Array<{ item: T; enriched: EnrichedResult }>;
  batchSize: number;
  totalBatches: number;
  geminiApiCalls: number;
  geminiBatchesSucceeded: number;
  geminiEnriched: number;
  fallbackEnriched: number;
  quotaStopped: boolean;
};

function isQuotaExhaustedError(err: unknown): boolean {
  return /429|quota|exhausted|rate limit|too many requests|no gemini api key/i.test(String(err));
}

/**
 * Free-tier friendly batched opportunity enricher:
 *  - Groups all new opportunities into batches of `batchSize` (default 10).
 *  - Sends ONE Gemini API request per batch (NOT one per opportunity), sequentially with a
 *    polite pause between batches so free-tier RPM/RPD limits are respected.
 *  - Invokes `onBatchComplete` after every batch so enriched rows are saved progressively to DB.
 *  - Gracefully falls back per-item (or if quota/time budget runs out) using the exact same JSON schema.
 */
export async function enrichOpportunityBatch<T extends EnrichableInput>(
  items: T[],
  options: BatchEnrichOptions<T> = {},
): Promise<BatchEnrichSummary<T>> {
  const batchSize = Math.max(1, Math.min(options.batchSize ?? DEFAULT_GEMINI_BATCH_SIZE, 20));
  const batchDelayMs = Math.max(0, options.batchDelayMs ?? DEFAULT_BATCH_DELAY_MS);
  const deadline = Date.now() + (options.budgetMs ?? 175_000);
  const geminiReady = hasGeminiConfigured();

  const allResults: Array<{ item: T; enriched: EnrichedResult }> = [];
  const totalBatches = Math.ceil(items.length / batchSize);
  let geminiApiCalls = 0;
  let geminiBatchesSucceeded = 0;
  let geminiEnriched = 0;
  let fallbackEnriched = 0;
  let quotaStopped = false;

  for (let b = 0; b < totalBatches; b++) {
    const start = b * batchSize;
    const slice = items.slice(start, start + batchSize);

    // Polite pause between sequential Gemini batch calls to stay within free-tier RPM limits.
    if (b > 0 && geminiReady && !quotaStopped && batchDelayMs > 0 && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, batchDelayMs));
    }

    const parsedById = new Map<string, StructuredOpportunityDescription>();

    if (geminiReady && !quotaStopped && Date.now() < deadline - 5_000) {
      const batchInput = slice.map((item, idx) => ({
        item_id: String(start + idx),
        input: item,
      }));
      geminiApiCalls++;

      try {
        const res = await extractOpportunityBatchStructure(batchInput);
        const returned = Array.isArray(res?.items) ? res.items : [];
        let validInBatch = 0;
        for (const entry of returned) {
          if (!entry || typeof entry.item_id !== "string") continue;
          const normalized = normalizeStructuredPayload(entry, "gemini");
          if (normalized) {
            parsedById.set(entry.item_id, normalized);
            validInBatch++;
          }
        }
        if (validInBatch > 0) geminiBatchesSucceeded++;
      } catch (err) {
        console.warn(`Gemini batch #${b + 1}/${totalBatches} (${slice.length} items) failed:`, String(err).slice(0, 180));
        if (isQuotaExhaustedError(err)) {
          quotaStopped = true;
        }
      }
    }

    const batchResults: Array<{ item: T; enriched: EnrichedResult }> = slice.map((item, idx) => {
      const id = String(start + idx);
      const fromGemini = parsedById.get(id);
      if (fromGemini) {
        geminiEnriched++;
        return { item, enriched: finalizeStructured(item, fromGemini, true) };
      }
      fallbackEnriched++;
      return { item, enriched: finalizeStructured(item, buildFallbackStructuredDescription(item), false) };
    });

    if (options.onBatchComplete) {
      await options.onBatchComplete(batchResults, b);
    }

    allResults.push(...batchResults);
  }

  return {
    results: allResults,
    batchSize,
    totalBatches,
    geminiApiCalls,
    geminiBatchesSucceeded,
    geminiEnriched,
    fallbackEnriched,
    quotaStopped,
  };
}
