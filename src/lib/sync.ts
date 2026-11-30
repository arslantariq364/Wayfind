import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAllowedCategories } from "./categories";
import { buildMatcher, COURSE_MIN_MATCH_SCORE, type MatchableOpportunity } from "./matching";
import { DEFAULT_GEMINI_BATCH_SIZE, enrichOpportunityBatch } from "./opportunity-enrich";
import {
  buildFallbackStructuredDescription,
  parseStructuredDescription,
  serializeStructuredDescription,
  structuredToReadableText,
} from "./opportunity-schema";
import {
  canonicalKeys,
  computeCanonicalKey,
  computeSourceHash,
  dedupeCrossSource,
  deriveCostKind,
  deriveDeadlineState,
  deriveOpenToPakistan,
  getDbDeadlineCutoff,
  isOpportunityExpired,
  isOpportunityStale,
  isSourceDegraded,
  mergeFetcherOverGemini,
  validateApplicationUrl,
  verifyOpportunityListing,
  checkApplicationLinkHttp,
  type LinkCheckHttpResult,
} from "./opportunity-trust";
import { fetchAllSources, sourceNamesFor, SOURCES, TIERS, type SourceResult, type Tier } from "./sources";
import { urlHash } from "./sources/sitemap";
import { canonicalizeUrl } from "./opportunity-trust";
import { verifiedCategory } from "./source-categories";
import { isTechRole } from "./tech";
import { isTechInternship } from "./sources/remoshift";
import type { Category, Opportunity, OpportunityInput, Profile } from "./types";

const MATCH_MIN = 35;
/** Sources whose every listing is a job; their titles must be tech roles. */
const JOB_BOARDS = new Set([
  "arbeitnow",
  "remotive",
  "himalayas",
  "jobicy",
  "remoteok",
  "workingnomads",
  "weworkremotely",
  "remoshift",
  "openintern",
]);
const NOTIFY_MIN = 70;
const MAX_MATCHES = 300;

type ExistingOpportunityMeta = {
  id: string;
  source: string;
  external_id: string;
  description: string | null;
  source_hash?: string | null;
  updated_at: string | null;
  last_seen_at?: string | null;
  enrichment_source?: string | null;
  dedupe_keys?: string[];
};

export type FetchSourceTelemetry = SourceResult & {
  inserted: number;
  updated: number;
  pruned: number;
  degraded: boolean;
  skippedReason?: string;
};

async function loadExistingBySource(
  admin: SupabaseClient,
  sourceNames: string[],
): Promise<Map<string, ExistingOpportunityMeta>> {
  const map = new Map<string, ExistingOpportunityMeta>();
  if (!sourceNames.length) return map;

  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin
      .from("opportunities")
      .select("id, source, external_id, description, source_hash, updated_at, last_seen_at, enrichment_source")
      .in("source", sourceNames)
      .range(from, from + 999);
    if (error) throw new Error(`Failed to load existing opportunities: ${error.message}`);
    const rows = (data ?? []) as ExistingOpportunityMeta[];
    for (const row of rows) {
      map.set(`${row.source}:${row.external_id}`, row);
    }
    if (rows.length < 1000) break;
  }
  return map;
}

async function loadLastGoodCounts(admin: SupabaseClient): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  const { data } = await admin
    .from("sync_runs")
    .select("results")
    .order("started_at", { ascending: false })
    .limit(10);

  for (const row of (data ?? []) as Array<{ results?: { results?: Array<{ source?: string; ok?: boolean; count?: number; degraded?: boolean }> } }>) {
    for (const r of row.results?.results ?? []) {
      if (r.source && r.ok && !r.degraded && typeof r.count === "number" && r.count > 0 && !counts.has(r.source)) {
        counts.set(r.source, r.count);
      }
    }
  }
  return counts;
}

function missingKeyReason(source: string): string | undefined {
  if (source === "clist" && (!process.env.CLIST_USERNAME || !process.env.CLIST_API_KEY)) {
    return "skipped_missing_key: CLIST_USERNAME / CLIST_API_KEY not set";
  }
  if (source === "kaggle" && !process.env.KAGGLE_API_TOKEN && (!process.env.KAGGLE_USERNAME || !process.env.KAGGLE_KEY)) {
    return "skipped_missing_key: KAGGLE_API_TOKEN / KAGGLE_USERNAME not set";
  }
  return undefined;
}

export type SyncOptions = {
  tier?: Tier;
  sources?: string[];
  pruneMode?: "window" | "immediate";
  batchSize?: number;
  backfill?: boolean;
  backfillLimit?: number;
  includeFallback?: boolean;
  parallel?: boolean;
  concurrency?: number;
  routeBudgetMs?: number;
  /** Perform live HTTP link reachability verification during sync. */
  verifyLinksHttp?: boolean;
  /** Test seam for injecting HTTP link verification results. */
  httpLinkVerifier?: (url: string) => Promise<LinkCheckHttpResult>;
  /** Test seam for deterministic unit testing without live HTTP. */
  fetchOverride?: (checkpoints: Map<string, string | null>) => Promise<{ items: OpportunityInput[]; results: SourceResult[] }>;
};

type SyncCheckpointRow = {
  source_id: string;
  phase: string;
  cursor: string | null;
  last_success_at: string | null;
  last_good_count: number;
};

async function loadSyncCheckpoints(admin: SupabaseClient, sourceNames: string[]): Promise<Map<string, SyncCheckpointRow>> {
  const map = new Map<string, SyncCheckpointRow>();
  if (!sourceNames.length) return map;
  try {
    const { data, error } = await admin
      .from("sync_checkpoints")
      .select("source_id, phase, cursor, last_success_at, last_good_count")
      .in("source_id", sourceNames)
      .eq("phase", "fetch");
    if (error || !Array.isArray(data)) return map;
    for (const row of data as SyncCheckpointRow[]) {
      if (row.source_id) map.set(row.source_id, row);
    }
  } catch {
    // Gracefully return empty map when sync_checkpoints is absent in unit mocks.
  }
  return map;
}

async function upsertSyncCheckpoint(
  admin: SupabaseClient,
  row: { source_id: string; phase: "fetch"; cursor: string | null; last_success_at: string | null; last_good_count: number; updated_at: string },
): Promise<void> {
  try {
    const { error } = await admin.from("sync_checkpoints").upsert(row, { onConflict: "source_id,phase" });
    if (error) console.warn(`sync: checkpoint upsert failed for ${row.source_id}:`, error.message);
  } catch {
    // Ignore in minimal unit test mocks that do not implement sync_checkpoints writes.
  }
}

async function loadSeenHashesBySource(admin: SupabaseClient, sourceNames: string[]): Promise<Map<string, Set<string>>> {
  const map = new Map<string, Set<string>>();
  if (!sourceNames.length) return map;
  try {
    const cutoff7d = new Date(Date.now() - 7 * 86_400_000).toISOString();
    const { data, error } = await admin
      .from("seen_urls")
      .select("source_id, url_hash, last_status, last_seen_at")
      .in("source_id", sourceNames)
      .gte("last_seen_at", cutoff7d);
    if (error || !Array.isArray(data)) return map;
    for (const row of data as Array<{ source_id: string; url_hash: string; last_status: string; last_seen_at: string }>) {
      // Cache past/irrelevant/blocked/disallowed URLs so they aren't re-crawled; keep active `ok` events fresh.
      if (row.last_status === "ok") continue;
      if (!map.has(row.source_id)) map.set(row.source_id, new Set());
      map.get(row.source_id)!.add(row.url_hash);
    }
  } catch {
    // Gracefully skip in minimal unit test mocks.
  }
  return map;
}

async function upsertSeenUrls(
  admin: SupabaseClient,
  sourceId: string,
  entries: NonNullable<SourceResult["seenUrls"]>,
  nowIso: string,
): Promise<void> {
  if (!entries.length) return;
  try {
    const rows = entries.map((e) => ({
      source_id: sourceId,
      url_hash: urlHash(e.url),
      canonical_url: canonicalizeUrl(e.url) || e.url,
      last_seen_at: nowIso,
      last_status: e.status,
    }));
    for (let i = 0; i < rows.length; i += 200) {
      await admin.from("seen_urls").upsert(rows.slice(i, i + 200), { onConflict: "source_id,url_hash" });
    }
  } catch {
    // Gracefully skip in minimal unit test mocks.
  }
}

/**
 * Phase 1 (fetch):
 *  - Fetches sources, filters tech/category rules, and collapses cross-source duplicates.
 *  - Computes source_hash: unchanged rows only get a last_seen_at/updated_at heartbeat;
 *    new or changed rows update all fetcher fields immediately and mark enrichment_source = 'pending'.
 *  - Guards pruning against degraded/empty upstream responses (<20% of last good count).
 */
function readableSourceDescription(row: Pick<Opportunity, "description" | "source_description">): string | null {
  if (row.source_description && row.source_description.trim()) return row.source_description;
  const parsed = parseStructuredDescription(row.description);
  if (parsed) return structuredToReadableText(parsed);
  return row.description;
}

/** Best-effort reassignment of user references before deleting a cross-source duplicate loser. */
async function reassignDuplicateReferences(admin: SupabaseClient, loserId: string, winnerId: string): Promise<boolean> {
  try {
    const { data: saved, error: savedErr } = await admin.from("saved_opportunities").select("user_id, status").eq("opportunity_id", loserId);
    if (savedErr) throw savedErr;
    if (saved?.length) {
      const { error } = await admin.from("saved_opportunities").upsert(
        saved.map((r) => ({ user_id: r.user_id, opportunity_id: winnerId, status: r.status })),
        { onConflict: "user_id,opportunity_id", ignoreDuplicates: true },
      );
      if (error) throw error;
    }
    const { data: matches, error: matchesErr } = await admin.from("user_matches").select("user_id, score, reasons").eq("opportunity_id", loserId);
    if (matchesErr) throw matchesErr;
    if (matches?.length) {
      const { error } = await admin.from("user_matches").upsert(
        matches.map((r) => ({ user_id: r.user_id, opportunity_id: winnerId, score: r.score, reasons: r.reasons })),
        { onConflict: "user_id,opportunity_id", ignoreDuplicates: true },
      );
      if (error) throw error;
    }
    const { data: notifs, error: notifsErr } = await admin.from("notifications").select("user_id, type, title, body").eq("opportunity_id", loserId);
    if (notifsErr) throw notifsErr;
    if (notifs?.length) {
      const { error } = await admin.from("notifications").upsert(
        notifs.map((r) => ({ user_id: r.user_id, opportunity_id: winnerId, type: r.type, title: r.title, body: r.body })),
        { onConflict: "user_id,opportunity_id,type", ignoreDuplicates: true },
      );
      if (error) throw error;
    }
    const { data: insights, error: insightsErr } = await admin.from("ai_insights").select("user_id, content").eq("opportunity_id", loserId);
    if (insightsErr) throw insightsErr;
    if (insights?.length) {
      const { error } = await admin.from("ai_insights").upsert(
        insights.map((r) => ({ user_id: r.user_id, opportunity_id: winnerId, content: r.content })),
        { onConflict: "user_id,opportunity_id", ignoreDuplicates: true },
      );
      if (error) throw error;
    }
    return true;
  } catch (e) {
    console.warn(`sync: failed to reassign references for duplicate ${loserId}:`, e instanceof Error ? e.message : e);
    return false;
  }
}

export async function syncFetchPhase(admin: SupabaseClient, tierOrOpts: Tier | SyncOptions = "all") {
  const opts: SyncOptions = typeof tierOrOpts === "string" ? { tier: tierOrOpts } : tierOrOpts;
  const tier: Tier = opts.tier ?? "all";
  const pruneMode = opts.pruneMode ?? "window";
  const parallel = opts.parallel ?? process.env.SYNC_PARALLEL !== "false";

  const { data: run } = await admin.from("sync_runs").insert({}).select("id").single();
  const targetSources = sourceNamesFor(tier, opts.sources);
  const [lastGoodCounts, checkpointMap, seenHashesBySource] = await Promise.all([
    loadLastGoodCounts(admin),
    loadSyncCheckpoints(admin, targetSources),
    loadSeenHashesBySource(admin, targetSources),
  ]);
  const cursorBySource = new Map<string, string | null>(
    targetSources.map((s) => [s, checkpointMap.get(s)?.cursor ?? null]),
  );

  const { items, results } = opts.fetchOverride
    ? await opts.fetchOverride(cursorBySource)
    : await fetchAllSources(tier, opts.sources, {
        parallel,
        concurrency: opts.concurrency,
        routeBudgetMs: opts.routeBudgetMs,
        checkpoints: cursorBySource,
        seenHashesBySource,
      });

  const fixed: string[] = [];
  const checked = items.flatMap((i) => {
    if (JOB_BOARDS.has(i.source)) {
      const isTech = isTechRole(i.title) || (i.category === "internships" && isTechInternship(i.title));
      if (!isTech) return [];
    }
    const category = verifiedCategory(i.source, i.category);
    if (category !== i.category) fixed.push(`${i.source}:${i.external_id} ${i.category} -> ${category ?? "dropped"}`);
    if (!category) return [];

    // Verification: URL validity, deadline/event expiry, and freshness
    const verification = verifyOpportunityListing(i);
    if (!verification.valid) {
      if (verification.status === "invalid_url") {
        console.warn(`sync: dropped ${i.source}:${i.external_id} with invalid URL (${verification.reason}): ${i.url}`);
      }
      return [];
    }

    return [{ ...i, category, url: validateApplicationUrl(i.url).normalizedUrl ?? i.url }];
  });
  if (fixed.length) console.warn(`sync: corrected ${fixed.length} categories`, fixed.slice(0, 20));

  // If HTTP link verification is configured (or test verifier supplied), verify link reachability
  let verifiedCandidates = checked;
  if (opts.httpLinkVerifier || (opts.verifyLinksHttp && !opts.fetchOverride)) {
    const verifier = opts.httpLinkVerifier ?? ((u: string) => checkApplicationLinkHttp(u));
    const verifiedList: OpportunityInput[] = [];
    const poolLimit = 8;
    for (let idx = 0; idx < checked.length; idx += poolLimit) {
      const slice = checked.slice(idx, idx + poolLimit);
      const results = await Promise.all(
        slice.map(async (item) => {
          try {
            const check = await verifier(item.url);
            if (!check.reachable) {
              console.warn(`sync: dropped ${item.source}:${item.external_id} with unreachable URL (${check.reason}): ${item.url}`);
              return null;
            }
            if (check.finalUrl && check.finalUrl !== item.url) {
              return { ...item, url: check.finalUrl };
            }
            return item;
          } catch (err) {
            console.warn(`sync: HTTP link check failed for ${item.url}:`, err);
            return null;
          }
        }),
      );
      for (const res of results) {
        if (res) verifiedList.push(res);
      }
    }
    verifiedCandidates = verifiedList;
  }

  // Within-source dedup then cross-source dedup
  const withinSourceDeduped = [...new Map(verifiedCandidates.map((i) => [`${i.source}:${i.external_id}`, i])).values()];
  const dedupedBatch = dedupeCrossSource(withinSourceDeduped);
  const fetchedSources = results.map((r) => r.source);
  const existingMap = await loadExistingBySource(admin, fetchedSources);

  // Count existing DB rows per source as a fallback baseline when sync_runs has no history yet.
  const existingCountBySource = new Map<string, number>();
  for (const row of existingMap.values()) {
    existingCountBySource.set(row.source, (existingCountBySource.get(row.source) ?? 0) + 1);
  }

  const heartbeatUpdates: Array<{ id: string; data: Record<string, unknown> }> = [];
  const seenExistingSet = new Set<string>();
  const fetchedKeysBySource = new Map<string, Set<string>>();
  const upsertRows: Record<string, unknown>[] = [];
  const insertedBySource = new Map<string, number>();
  const updatedBySource = new Map<string, number>();
  const nowIso = new Date().toISOString();

  for (const item of dedupedBatch) {
    const key = `${item.source}:${item.external_id}`;
    if (!fetchedKeysBySource.has(item.source)) fetchedKeysBySource.set(item.source, new Set());
    fetchedKeysBySource.get(item.source)!.add(item.external_id);
    for (const ref of item.raw_sources ?? []) {
      if (!fetchedKeysBySource.has(ref.source)) fetchedKeysBySource.set(ref.source, new Set());
      fetchedKeysBySource.get(ref.source)!.add(ref.external_id);
    }

    const costKind = deriveCostKind(item);
    const deadlineState = deriveDeadlineState(item);
    const openToPakistan = deriveOpenToPakistan(item);
    const canonicalKey = item.canonical_key ?? computeCanonicalKey(item);
    const itemDedupeKeys = item.dedupe_keys?.length ? item.dedupe_keys : canonicalKeys(item);
    const rawSources = item.raw_sources ?? [{ source: item.source, external_id: item.external_id, url: item.url }];
    const sourceHash = computeSourceHash({ ...item, cost_kind: costKind });
    const existing = existingMap.get(key);

    if (existing) {
      seenExistingSet.add(existing.id);
      if (existing.source_hash === sourceHash) {
        heartbeatUpdates.push({
          id: existing.id,
          data: {
            last_seen_at: nowIso,
            updated_at: nowIso,
            canonical_key: canonicalKey,
            dedupe_keys: itemDedupeKeys,
            raw_sources: rawSources,
            source_description: item.description ?? null,
          },
        });
        continue;
      }
      updatedBySource.set(item.source, (updatedBySource.get(item.source) ?? 0) + 1);
    } else {
      if (isOpportunityExpired(item).expired) {
        continue;
      }
      insertedBySource.set(item.source, (insertedBySource.get(item.source) ?? 0) + 1);
    }

    const fallbackStructured = mergeFetcherOverGemini(
      { ...item, cost_kind: costKind, open_to_pakistan: openToPakistan },
      buildFallbackStructuredDescription({
        category: item.category,
        title: item.title,
        organization: item.organization,
        description: item.description,
        location: item.location,
        is_remote: item.is_remote,
        is_free: item.is_free,
        reward: item.reward,
        tags: item.tags,
        details: item.details,
      }),
    );

    const rest = { ...item };
    delete rest.details;
    upsertRows.push({
      ...rest,
      ends_at: item.ends_at ?? null,
      cost_kind: costKind,
      deadline_state: deadlineState,
      open_to_pakistan: openToPakistan,
      canonical_key: canonicalKey,
      dedupe_keys: itemDedupeKeys,
      source_hash: sourceHash,
      source_description: item.description ?? null,
      last_seen_at: nowIso,
      updated_at: nowIso,
      enrichment_source: "pending",
      raw_sources: rawSources,
      description: serializeStructuredDescription(fallbackStructured),
    });
  }

  const HEARTBEAT_CHUNK_SIZE = 25;
  for (let i = 0; i < heartbeatUpdates.length; i += HEARTBEAT_CHUNK_SIZE) {
    const chunk = heartbeatUpdates.slice(i, i + HEARTBEAT_CHUNK_SIZE);
    await Promise.all(
      chunk.map(async (hb) => {
        const { error } = await admin.from("opportunities").update(hb.data).eq("id", hb.id);
        if (error) console.warn("sync: heartbeat update failed:", error.message);
      }),
    );
  }

  for (let i = 0; i < upsertRows.length; i += 100) {
    const chunk = upsertRows.slice(i, i + 100);
    const { error } = await admin
      .from("opportunities")
      .upsert(chunk, { onConflict: "source,external_id", ignoreDuplicates: false });
    if (error) throw new Error(`Upsert opportunities failed: ${error.message}`);
  }

  // Delete cross-source duplicate losers in DB that share dedupe_keys with a winner.
  let removedCount = 0;
  const winnerByComposite = new Map<string, { dedupeKeys: string[] }>();
  const allWinnerKeys = new Set<string>();
  for (const item of dedupedBatch) {
    const keys = item.dedupe_keys?.length ? item.dedupe_keys : canonicalKeys(item);
    if (!keys.length) continue;
    winnerByComposite.set(`${item.source}:${item.external_id}`, { dedupeKeys: keys });
    for (const k of keys) allWinnerKeys.add(k);
  }
  if (allWinnerKeys.size > 0) {
    const keyList = [...allWinnerKeys];
    const overlapping: Array<{ id: string; source: string; external_id: string; dedupe_keys?: string[] }> = [];
    for (let i = 0; i < keyList.length; i += 100) {
      const { data: overlapRows } = await admin
        .from("opportunities")
        .select("id, source, external_id, dedupe_keys")
        .overlaps("dedupe_keys", keyList.slice(i, i + 100));
      if (overlapRows?.length) {
        overlapping.push(...(overlapRows as Array<{ id: string; source: string; external_id: string; dedupe_keys?: string[] }>));
      }
    }
    const keyToWinnerId = new Map<string, string>();
    for (const [composite, winnerMeta] of winnerByComposite) {
      const existingWinner = existingMap.get(composite);
      if (existingWinner) {
        for (const k of winnerMeta.dedupeKeys) keyToWinnerId.set(k, existingWinner.id);
      }
    }
    for (const row of overlapping) {
      const composite = `${row.source}:${row.external_id}`;
      const winnerMeta = winnerByComposite.get(composite);
      if (winnerMeta) {
        for (const k of winnerMeta.dedupeKeys) keyToWinnerId.set(k, row.id);
      }
    }
    const loserIdsToDelete: string[] = [];
    const reassignmentTasks: Array<{ rowId: string; winnerId: string }> = [];
    for (const row of overlapping) {
      const composite = `${row.source}:${row.external_id}`;
      if (winnerByComposite.has(composite)) continue;
      const winnerId = (row.dedupe_keys ?? []).map((k) => keyToWinnerId.get(k)).find(Boolean) ?? [...keyToWinnerId.values()][0];
      if (!winnerId || winnerId === row.id) continue;
      reassignmentTasks.push({ rowId: row.id, winnerId });
    }
    const REASSIGN_CHUNK_SIZE = 15;
    for (let i = 0; i < reassignmentTasks.length; i += REASSIGN_CHUNK_SIZE) {
      const chunk = reassignmentTasks.slice(i, i + REASSIGN_CHUNK_SIZE);
      const results = await Promise.all(
        chunk.map(async (task) => {
          const ok = await reassignDuplicateReferences(admin, task.rowId, task.winnerId);
          return ok ? task.rowId : null;
        }),
      );
      for (const id of results) {
        if (id) loserIdsToDelete.push(id);
      }
    }
    for (let i = 0; i < loserIdsToDelete.length; i += 200) {
      await admin.from("opportunities").delete().in("id", loserIdsToDelete.slice(i, i + 200));
      removedCount += Math.min(200, loserIdsToDelete.length - i);
    }
  }

  // Remove non-tech job-board rows saved earlier.
  const { data: jobRows } = await admin.from("opportunities").select("id, title, category, source").in("source", [...JOB_BOARDS]);
  const nonTech = (jobRows ?? []).filter((r) => {
    // Dedicated tech internship feeds are curated exclusively for tech
    if (r.source === "openintern") return false;
    if (r.category === "internships") return !isTechRole(r.title) && !isTechInternship(r.title);
    return !isTechRole(r.title);
  }).map((r) => r.id as string);
  for (let i = 0; i < nonTech.length; i += 200) {
    await admin.from("opportunities").delete().in("id", nonTech.slice(i, i + 200));
    removedCount += Math.min(200, nonTech.length - i);
  }

  // Drop rows from discontinued sources & removed curated entries (degrade-guarded).
  await admin.from("opportunities").delete().not("source", "in", `(${Object.keys(SOURCES).join(",")})`);
  const curatedResult = results.find((r) => r.source === "curated");
  const curatedCheckpointBaseline = checkpointMap.get("curated")?.last_good_count;
  const curatedBaseline =
    (curatedCheckpointBaseline && curatedCheckpointBaseline > 0 ? curatedCheckpointBaseline : null) ??
    lastGoodCounts.get("curated") ??
    existingCountBySource.get("curated") ??
    null;
  const curatedPartial = Boolean(curatedResult?.partial || curatedResult?.nextCursor || curatedResult?.skippedReason);
  const curatedDegraded = curatedResult && !curatedPartial ? isSourceDegraded(curatedResult.count, curatedBaseline) : false;
  if (curatedResult?.ok && !curatedPartial && !curatedDegraded) {
    const liveCurated = fetchedKeysBySource.get("curated") ?? new Set<string>();
    const staleCuratedIds = [...existingMap.values()]
      .filter((r) => r.source === "curated" && !liveCurated.has(r.external_id))
      .map((r) => r.id);
    for (let i = 0; i < staleCuratedIds.length; i += 200) {
      await admin.from("opportunities").delete().in("id", staleCuratedIds.slice(i, i + 200));
      removedCount += Math.min(200, staleCuratedIds.length - i);
    }
  }

  // Prune missing rows ONLY for full (non-resumed), complete, non-degraded, ok sources; persist resumable checkpoints.
  const now = Date.now();
  const telemetry: FetchSourceTelemetry[] = [];
  for (const r of results) {
    const skipNote = r.skippedReason ?? missingKeyReason(r.source);
    const prevCheckpoint = checkpointMap.get(r.source);
    const wasResumed = Boolean(cursorBySource.get(r.source));
    const checkpointBaseline = prevCheckpoint && prevCheckpoint.last_good_count > 0 ? prevCheckpoint.last_good_count : null;
    const baseline = checkpointBaseline ?? lastGoodCounts.get(r.source) ?? existingCountBySource.get(r.source) ?? null;
    const isPartial = Boolean(r.partial || r.nextCursor);
    // Resumed tail runs only contain the remaining pages, so they must neither trigger degrade false-alarms nor prune earlier pages.
    const degraded = r.ok && !isPartial && !wasResumed && !skipNote ? isSourceDegraded(r.count, baseline) : false;
    let pruned = 0;

    if (r.ok && !isPartial && !wasResumed && !degraded && !skipNote && r.source !== "curated") {
      if (pruneMode === "immediate") {
        const liveIds = fetchedKeysBySource.get(r.source) ?? new Set<string>();
        const missingIds = [...existingMap.values()]
          .filter((row) => row.source === r.source && !liveIds.has(row.external_id))
          .map((row) => row.id);
        for (let i = 0; i < missingIds.length; i += 200) {
          await admin.from("opportunities").delete().in("id", missingIds.slice(i, i + 200));
          pruned += Math.min(200, missingIds.length - i);
        }
      } else {
        const windowH = (TIERS.slow as readonly string[]).includes(r.source) ? 30 : 7;
        const cutoffIso = new Date(now - windowH * 3_600_000).toISOString();
        const staleIds = [...existingMap.values()]
          .filter((row) => row.source === r.source && !seenExistingSet.has(row.id) && row.updated_at && row.updated_at < cutoffIso)
          .map((row) => row.id);
        for (let i = 0; i < staleIds.length; i += 200) {
          await admin.from("opportunities").delete().in("id", staleIds.slice(i, i + 200));
          pruned += Math.min(200, staleIds.length - i);
        }
        await admin.from("opportunities").delete().eq("source", r.source).lt("updated_at", cutoffIso);
      }
      removedCount += pruned;
    }

    if (r.ok && (!skipNote || r.skippedReason === "route_budget_deferred")) {
      if (isPartial) {
        await upsertSyncCheckpoint(admin, {
          source_id: r.source,
          phase: "fetch",
          cursor: r.nextCursor ?? prevCheckpoint?.cursor ?? null,
          last_success_at: prevCheckpoint?.last_success_at ?? null,
          last_good_count: prevCheckpoint?.last_good_count ?? 0,
          updated_at: nowIso,
        });
      } else {
        const nextGoodCount =
          !wasResumed && !degraded && r.count > 0
            ? r.count
            : Math.max(prevCheckpoint?.last_good_count ?? 0, wasResumed ? r.count : 0);
        await upsertSyncCheckpoint(admin, {
          source_id: r.source,
          phase: "fetch",
          cursor: null,
          last_success_at: !degraded ? nowIso : (prevCheckpoint?.last_success_at ?? null),
          last_good_count: nextGoodCount,
          updated_at: nowIso,
        });
      }
    }

    if (r.seenUrls?.length) {
      await upsertSeenUrls(admin, r.source, r.seenUrls, nowIso);
    }

    const telemetryEntry = { ...r };
    delete telemetryEntry.seenUrls;
    telemetry.push({
      ...telemetryEntry,
      inserted: insertedBySource.get(r.source) ?? 0,
      updated: updatedBySource.get(r.source) ?? 0,
      pruned,
      degraded,
      ...(skipNote ? { skippedReason: skipNote } : {}),
    });
  }

  // Drop expired listings (deadline or ends_at passed > 3 days ago, completed single-day events, or feed jobs older than 60 days).
  const expiredCutoff = new Date(now - 3 * 86_400_000).toISOString();
  await admin.from("opportunities").delete().lt("deadline", expiredCutoff);
  await admin.from("opportunities").delete().lt("ends_at", expiredCutoff);
  await admin
    .from("opportunities")
    .delete()
    .is("deadline", null)
    .is("ends_at", null)
    .lt("starts_at", expiredCutoff);
  await admin
    .from("opportunities")
    .delete()
    .in("source", [...JOB_BOARDS])
    .lt("posted_at", new Date(now - 60 * 86_400_000).toISOString());

  const insertedCount = [...insertedBySource.values()].reduce((a, b) => a + b, 0);
  const updatedCount = [...updatedBySource.values()].reduce((a, b) => a + b, 0);

  const summary = {
    tier,
    pruneMode,
    fetched: dedupedBatch.length,
    existingSkipped: heartbeatUpdates.length,
    insertedCount,
    updatedCount,
    newInserted: insertedCount,
    upserted: insertedCount + updatedCount,
    removedCount,
    results: telemetry,
  };

  if (run) {
    await admin
      .from("sync_runs")
      .update({ finished_at: new Date().toISOString(), results: summary })
      .eq("id", run.id);
  }
  return summary;
}

/**
 * Phase 2 (enrich):
 *  - Drains rows with enrichment_source = 'pending' in bounded Gemini batches (<=10 per call).
 *  - Fetcher-wins merge is applied automatically inside enrichOpportunityBatch -> finalizeStructured.
 */
export async function syncEnrichPhase(
  admin: SupabaseClient,
  opts: { batchSize?: number; limit?: number; enrichBatchOverride?: typeof enrichOpportunityBatch } = {},
) {
  const batchSize = Math.max(1, Math.min(opts.batchSize ?? DEFAULT_GEMINI_BATCH_SIZE, 10));
  const limit = Math.max(1, Math.min(opts.limit ?? 50, 200));

  const { data, error } = await admin
    .from("opportunities")
    .select("*")
    .eq("enrichment_source", "pending")
    .order("last_seen_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Failed to load pending enrichment rows: ${error.message}`);

  const rows = (data ?? []) as Opportunity[];
  if (!rows.length) {
    return {
      pendingScanned: 0,
      enrichedUpdated: 0,
      batchSize,
      totalBatches: 0,
      geminiApiCalls: 0,
      geminiBatchesSucceeded: 0,
      geminiEnriched: 0,
      fallbackEnriched: 0,
      quotaStopped: false,
    };
  }

  let enrichedUpdated = 0;
  const runEnrichBatch = opts.enrichBatchOverride ?? enrichOpportunityBatch;
  const batchSummary = await runEnrichBatch(
    rows.map((row) => ({
      id: row.id,
      source: row.source,
      category: row.category as Category,
      title: row.title,
      organization: row.organization,
      description: readableSourceDescription(row),
      location: row.location,
      is_remote: row.is_remote,
      is_free: row.is_free,
      cost_kind: row.cost_kind,
      open_to_pakistan: row.open_to_pakistan,
      reward: row.reward,
      tags: row.tags ?? [],
    })),
    {
      batchSize,
      budgetMs: 165_000,
      onBatchComplete: async (batchResults) => {
        for (const { item, enriched } of batchResults) {
          const { error: upErr } = await admin
            .from("opportunities")
            .update({
              description: enriched.descriptionJson,
              tags: enriched.enrichedTags,
              enrichment_source: enriched.usedGemini ? "gemini" : "rule_fallback",
            })
            .eq("id", item.id);
          if (!upErr) enrichedUpdated++;
        }
      },
    },
  );

  return {
    pendingScanned: rows.length,
    enrichedUpdated,
    batchSize: batchSummary.batchSize,
    totalBatches: batchSummary.totalBatches,
    geminiApiCalls: batchSummary.geminiApiCalls,
    geminiBatchesSucceeded: batchSummary.geminiBatchesSucceeded,
    geminiEnriched: batchSummary.geminiEnriched,
    fallbackEnriched: batchSummary.fallbackEnriched,
    quotaStopped: batchSummary.quotaStopped,
  };
}

/** Combined sync (backward-compatible entrypoint). */
export async function syncOpportunities(admin: SupabaseClient, tierOrOpts: Tier | SyncOptions = "all") {
  const opts: SyncOptions = typeof tierOrOpts === "string" ? { tier: tierOrOpts } : tierOrOpts;
  const fetchRes = await syncFetchPhase(admin, opts);
  const enrichRes = await syncEnrichPhase(admin, { batchSize: opts.batchSize });
  let backfillStats = {
    scanned: 0,
    updated: 0,
    batchSize: enrichRes.batchSize,
    totalBatches: 0,
    geminiApiCalls: 0,
    geminiEnriched: 0,
    fallbackEnriched: 0,
    quotaStopped: false,
  };
  if (opts.backfill) {
    backfillStats = await backfillLegacyDescriptions(admin, {
      limit: opts.backfillLimit ?? 40,
      batchSize: enrichRes.batchSize,
      includeFallback: opts.includeFallback ?? false,
    });
  }
  return { ...fetchRes, ...enrichRes, backfill: backfillStats };
}

export async function backfillLegacyDescriptions(
  admin: SupabaseClient,
  opts: { limit?: number; batchSize?: number; includeFallback?: boolean } = {},
) {
  const limit = Math.max(1, Math.min(opts.limit ?? 40, 1000));
  const batchSize = Math.max(1, Math.min(opts.batchSize ?? DEFAULT_GEMINI_BATCH_SIZE, 10));
  const includeFallback = opts.includeFallback ?? false;

  const candidates: Opportunity[] = [];
  for (let from = 0; candidates.length < limit; from += 500) {
    const { data, error } = await admin.from("opportunities").select("*").range(from, from + 499);
    if (error) throw error;
    const rows = (data ?? []) as Opportunity[];
    for (const row of rows) {
      const parsed = parseStructuredDescription(row.description);
      const needsUpgrade = !parsed || (includeFallback && parsed.enrichment_source !== "gemini");
      if (needsUpgrade) {
        candidates.push(row);
        if (candidates.length >= limit) break;
      }
    }
    if (rows.length < 500) break;
  }

  if (!candidates.length) {
    return {
      scanned: 0,
      updated: 0,
      batchSize,
      totalBatches: 0,
      geminiApiCalls: 0,
      geminiEnriched: 0,
      fallbackEnriched: 0,
      quotaStopped: false,
    };
  }

  let updated = 0;
  const batchSummary = await enrichOpportunityBatch(
    candidates.map((row) => ({
      id: row.id,
      source: row.source,
      category: row.category as Category,
      title: row.title,
      organization: row.organization,
      description: readableSourceDescription(row),
      location: row.location,
      is_remote: row.is_remote,
      is_free: row.is_free,
      cost_kind: row.cost_kind,
      open_to_pakistan: row.open_to_pakistan,
      reward: row.reward,
      tags: row.tags ?? [],
    })),
    {
      batchSize,
      budgetMs: 165_000,
      onBatchComplete: async (batchResults) => {
        for (const { item, enriched } of batchResults) {
          const { error } = await admin
            .from("opportunities")
            .update({
              description: enriched.descriptionJson,
              tags: enriched.enrichedTags,
              enrichment_source: enriched.usedGemini ? "gemini" : "rule_fallback",
            })
            .eq("id", item.id);
          if (!error) updated++;
        }
      },
    },
  );

  return {
    scanned: candidates.length,
    updated,
    batchSize: batchSummary.batchSize,
    totalBatches: batchSummary.totalBatches,
    geminiApiCalls: batchSummary.geminiApiCalls,
    geminiEnriched: batchSummary.geminiEnriched,
    fallbackEnriched: batchSummary.fallbackEnriched,
    quotaStopped: batchSummary.quotaStopped,
  };
}

async function loadActiveOpportunities(admin: SupabaseClient): Promise<MatchableOpportunity[]> {
  const pktDateCutoff = getDbDeadlineCutoff();
  const all: MatchableOpportunity[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin
      .from("opportunities")
      // Same fields the live category pages score with (the structured description carries
      // eligibility and requirements), so stored matches agree with what users see.
      .select(
        "id, category, title, organization, description, tags, location, is_remote, is_free, reward, starts_at, ends_at, deadline, posted_at, open_to_pakistan",
      )
      .or(`deadline.is.null,deadline.gte.${pktDateCutoff}`)
      .or(`ends_at.is.null,ends_at.gte.${pktDateCutoff}`)
      .neq("open_to_pakistan", "no")
      .range(from, from + 999);
    if (error) throw error;
    all.push(...(data as MatchableOpportunity[]));
    if (!data || data.length < 1000) break;
  }
  return all.filter((o) => !isOpportunityExpired(o).expired && !isOpportunityStale(o).stale);
}

export async function refreshMatchesForUser(
  admin: SupabaseClient,
  profile: Profile,
  opportunities?: MatchableOpportunity[],
) {
  const allowed = new Set(getAllowedCategories(profile.preferred_categories));
  const opps = (opportunities ?? (await loadActiveOpportunities(admin))).filter((o) => allowed.has(o.category));
  const score = buildMatcher(profile);

  const scored = opps
    .map((o) => ({ o, ...score(o) }))
    .filter((m) => {
      const minScore = m.o.category === "courses" ? COURSE_MIN_MATCH_SCORE : MATCH_MIN;
      return m.score >= minScore && m.eligibility.status !== "ineligible";
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_MATCHES);

  // Upsert the new set first, then drop rows that fell out of it, so the feed is never empty
  // mid-refresh (the old delete-then-insert left a gap, and a failure left it empty).
  const rows = scored.map((m) => ({
    user_id: profile.id,
    opportunity_id: m.o.id,
    score: m.score,
    reasons: m.reasons,
  }));
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await admin.from("user_matches").upsert(rows.slice(i, i + 500), { onConflict: "user_id,opportunity_id" });
    if (error) throw error;
  }
  const keep = new Set(rows.map((r) => r.opportunity_id));
  const { data: existing, error: existingErr } = await admin.from("user_matches").select("opportunity_id").eq("user_id", profile.id);
  if (existingErr) throw existingErr;
  const stale = (existing ?? []).map((r) => r.opportunity_id as string).filter((id) => !keep.has(id));
  for (let i = 0; i < stale.length; i += 200) {
    const { error } = await admin.from("user_matches").delete().eq("user_id", profile.id).in("opportunity_id", stale.slice(i, i + 200));
    if (error) throw error;
  }

  const notify = scored.filter((m) => m.eligibility.status === "eligible" && m.score >= NOTIFY_MIN).slice(0, 12);
  if (notify.length) {
    await admin.from("notifications").upsert(
      notify.map((m) => ({
        user_id: profile.id,
        opportunity_id: m.o.id,
        type: "match",
        title: `${m.score}% match: ${m.o.title}`,
        body: m.reasons[0] ?? null,
      })),
      { onConflict: "user_id,opportunity_id,type", ignoreDuplicates: true },
    );
  }
  return { matches: scored.length, notified: notify.length };
}

export async function refreshAllUsers(admin: SupabaseClient) {
  const opps = await loadActiveOpportunities(admin);
  const { data: profiles, error } = await admin.from("profiles").select("*").eq("onboarded", true);
  if (error) throw error;
  // A few users at a time: fast as the user count grows, gentle on the database. One user's
  // failure is logged and doesn't stop the rest.
  const list = (profiles ?? []) as Profile[];
  const CONCURRENCY = 4;
  let users = 0;
  let failed = 0;
  for (let i = 0; i < list.length; i += CONCURRENCY) {
    const results = await Promise.allSettled(list.slice(i, i + CONCURRENCY).map((p) => refreshMatchesForUser(admin, p, opps)));
    for (const r of results) {
      if (r.status === "fulfilled") users++;
      else {
        failed++;
        console.error("match refresh failed", r.reason);
      }
    }
  }
  return { users, failed };
}
