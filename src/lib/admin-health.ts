import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sourceLabel } from "./opportunity-facts";
import { SOURCES } from "./sources";

export type SourceHealthMetric = {
  sourceId: string;
  sourceLabel: string;
  status: "healthy" | "degraded" | "stale" | "pending";
  lastSuccessAt: string | null;
  lastGoodCount: number;
  activeCount: number;
  expiredCount: number;
  totalListings: number;
  duplicatesCount: number;
  failedImportsCount: number;
  newestLastSeenAt: string | null;
  oldestLastSeenAt: string | null;
  pakistanEligibleCount: number;
  pakistanRestrictedCount: number;
  pakistanUnknownCount: number;
  pakistanCoveragePct: number;
};

export type SyncRunSummary = {
  id: string;
  startedAt: string;
  finishedAt: string | null;
  durationSeconds: number | null;
  upserted: number;
  removed: number;
  errors: string[];
};

export type SystemHealthData = {
  timestamp: string;
  totalOpportunities: number;
  totalActive: number;
  totalExpired: number;
  totalDuplicates: number;
  overallPakistanCoveragePct: number;
  sources: SourceHealthMetric[];
  recentSyncRuns: SyncRunSummary[];
};

export async function fetchSystemHealthData(admin: SupabaseClient): Promise<SystemHealthData> {
  const now = new Date();
  const nowIso = now.toISOString();

  // 1. Fetch checkpoints
  const { data: checkpoints } = await admin
    .from("sync_checkpoints")
    .select("source_id, phase, last_success_at, last_good_count, updated_at")
    .eq("phase", "fetch");

  const checkpointMap = new Map<string, { lastSuccessAt: string | null; lastGoodCount: number; updatedAt: string }>();
  for (const cp of checkpoints ?? []) {
    checkpointMap.set(cp.source_id, {
      lastSuccessAt: cp.last_success_at,
      lastGoodCount: cp.last_good_count ?? 0,
      updatedAt: cp.updated_at,
    });
  }

  // 2. Fetch seen_urls error counts
  const { data: seenUrlErrors } = await admin
    .from("seen_urls")
    .select("source_id, last_status")
    .in("last_status", ["error", "blocked"]);

  const failedImportsBySource = new Map<string, number>();
  for (const su of seenUrlErrors ?? []) {
    failedImportsBySource.set(su.source_id, (failedImportsBySource.get(su.source_id) ?? 0) + 1);
  }

  // 3. Fetch opportunities summary
  // Read key columns to compute metrics strictly from real DB records
  const { data: opps, error: oppsError } = await admin
    .from("opportunities")
    .select("source, deadline, ends_at, last_seen_at, open_to_pakistan, raw_sources, dedupe_keys");

  if (oppsError) {
    throw new Error(`Failed to load opportunity records for health check: ${oppsError.message}`);
  }

  const allOpps = opps ?? [];
  const sourceStats = new Map<
    string,
    {
      active: number;
      expired: number;
      duplicates: number;
      pkYes: number;
      pkNo: number;
      pkUnknown: number;
      newestSeen: string | null;
      oldestSeen: string | null;
    }
  >();

  const sourceNames = Object.keys(SOURCES);
  for (const s of sourceNames) {
    sourceStats.set(s, {
      active: 0,
      expired: 0,
      duplicates: 0,
      pkYes: 0,
      pkNo: 0,
      pkUnknown: 0,
      newestSeen: null,
      oldestSeen: null,
    });
  }

  let totalActive = 0;
  let totalExpired = 0;
  let totalDuplicates = 0;
  let totalPkYes = 0;

  for (const opp of allOpps) {
    const s = opp.source;
    let stat = sourceStats.get(s);
    if (!stat) {
      stat = {
        active: 0,
        expired: 0,
        duplicates: 0,
        pkYes: 0,
        pkNo: 0,
        pkUnknown: 0,
        newestSeen: null,
        oldestSeen: null,
      };
      sourceStats.set(s, stat);
    }

    const d = opp.deadline ? Date.parse(opp.deadline) : NaN;
    const e = opp.ends_at ? Date.parse(opp.ends_at) : NaN;
    const isExpired = (!Number.isNaN(d) && d < now.getTime()) || (!Number.isNaN(e) && e < now.getTime());

    if (isExpired) {
      stat.expired += 1;
      totalExpired += 1;
    } else {
      stat.active += 1;
      totalActive += 1;
    }

    const rawRefs = Array.isArray(opp.raw_sources) ? opp.raw_sources : [];
    const dedupeKeys = Array.isArray(opp.dedupe_keys) ? opp.dedupe_keys : [];
    if (rawRefs.length > 1 || dedupeKeys.length > 1) {
      stat.duplicates += 1;
      totalDuplicates += 1;
    }

    if (opp.open_to_pakistan === "yes") {
      stat.pkYes += 1;
      totalPkYes += 1;
    } else if (opp.open_to_pakistan === "no") {
      stat.pkNo += 1;
    } else {
      stat.pkUnknown += 1;
    }

    if (opp.last_seen_at) {
      if (!stat.newestSeen || opp.last_seen_at > stat.newestSeen) stat.newestSeen = opp.last_seen_at;
      if (!stat.oldestSeen || opp.last_seen_at < stat.oldestSeen) stat.oldestSeen = opp.last_seen_at;
    }
  }

  const sourcesList: SourceHealthMetric[] = sourceNames.map((s) => {
    const stat = sourceStats.get(s) ?? {
      active: 0,
      expired: 0,
      duplicates: 0,
      pkYes: 0,
      pkNo: 0,
      pkUnknown: 0,
      newestSeen: null,
      oldestSeen: null,
    };
    const cp = checkpointMap.get(s);
    const total = stat.active + stat.expired;
    const pkTotal = stat.pkYes + stat.pkNo + stat.pkUnknown;
    const coveragePct = pkTotal > 0 ? Math.round((stat.pkYes / pkTotal) * 100) : 0;

    let status: SourceHealthMetric["status"] = "pending";
    if (cp?.lastSuccessAt) {
      const hoursSinceSuccess = (now.getTime() - Date.parse(cp.lastSuccessAt)) / 3_600_000;
      if (hoursSinceSuccess > 48) {
        status = "stale";
      } else if (cp.lastGoodCount >= 5 && total < Math.ceil(cp.lastGoodCount * 0.2)) {
        status = "degraded";
      } else {
        status = "healthy";
      }
    } else if (total > 0) {
      status = "healthy";
    }

    return {
      sourceId: s,
      sourceLabel: sourceLabel(s),
      status,
      lastSuccessAt: cp?.lastSuccessAt ?? null,
      lastGoodCount: cp?.lastGoodCount ?? 0,
      activeCount: stat.active,
      expiredCount: stat.expired,
      totalListings: total,
      duplicatesCount: stat.duplicates,
      failedImportsCount: failedImportsBySource.get(s) ?? 0,
      newestLastSeenAt: stat.newestSeen,
      oldestLastSeenAt: stat.oldestSeen,
      pakistanEligibleCount: stat.pkYes,
      pakistanRestrictedCount: stat.pkNo,
      pakistanUnknownCount: stat.pkUnknown,
      pakistanCoveragePct: coveragePct,
    };
  });

  // 4. Fetch recent sync runs
  const { data: syncRuns } = await admin
    .from("sync_runs")
    .select("id, started_at, finished_at, results")
    .order("started_at", { ascending: false })
    .limit(10);

  const recentRuns: SyncRunSummary[] = (syncRuns ?? []).map((r) => {
    const s = Date.parse(r.started_at);
    const f = r.finished_at ? Date.parse(r.finished_at) : NaN;
    const duration = !Number.isNaN(s) && !Number.isNaN(f) ? Math.round((f - s) / 1000) : null;
    const res = r.results as { upserted?: number; removedCount?: number; errors?: string[] } | null;

    return {
      id: r.id,
      startedAt: r.started_at,
      finishedAt: r.finished_at,
      durationSeconds: duration,
      upserted: res?.upserted ?? 0,
      removed: res?.removedCount ?? 0,
      errors: Array.isArray(res?.errors) ? res.errors : [],
    };
  });

  const overallTotal = allOpps.length;
  const overallPkPct = overallTotal > 0 ? Math.round((totalPkYes / overallTotal) * 100) : 0;

  return {
    timestamp: nowIso,
    totalOpportunities: overallTotal,
    totalActive,
    totalExpired,
    totalDuplicates,
    overallPakistanCoveragePct: overallPkPct,
    sources: sourcesList,
    recentSyncRuns: recentRuns,
  };
}
