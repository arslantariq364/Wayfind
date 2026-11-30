import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isTier } from "@/lib/sources";
import {
  backfillLegacyDescriptions,
  refreshAllUsers,
  syncEnrichPhase,
  syncFetchPhase,
  syncOpportunities,
} from "@/lib/sync";

export const maxDuration = 300;

/**
 * Opportunity sync & match refresh endpoints:
 *   GET /api/sync?phase=fetch&tier=fast|slow|all
 *   GET /api/sync?phase=enrich&batch_size=10&limit=50
 *   GET /api/sync?phase=refresh
 *   GET /api/sync?tier=fast|slow|all  (combined fallback)
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const sp = request.nextUrl.searchParams;
  const admin = createAdminClient();
  const started = Date.now();

  const backfillOnly = sp.get("backfill_only") === "true";
  const includeFallback = sp.get("include_fallback") === "true";
  const limitRaw = Number(sp.get("limit") ?? "40");
  const backfillLimit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(1000, Math.floor(limitRaw)) : 40;
  const batchSizeRaw = Number(sp.get("batch_size") ?? "10");
  const batchSize = Number.isFinite(batchSizeRaw) && batchSizeRaw > 0 ? Math.min(10, Math.floor(batchSizeRaw)) : 10;

  if (backfillOnly) {
    const backfill = await backfillLegacyDescriptions(admin, { limit: backfillLimit, batchSize, includeFallback });
    const refresh = await refreshAllUsers(admin);
    return NextResponse.json({ ok: true, mode: "backfill_only", ms: Date.now() - started, backfill, ...refresh });
  }

  const phase = sp.get("phase");
  const tierParam = sp.get("tier") ?? "all";
  if (!isTier(tierParam)) {
    return NextResponse.json({ error: "tier must be fast, slow or all" }, { status: 400 });
  }
  const pruneParam = sp.get("prune") === "immediate" ? "immediate" : "window";
  const backfill = sp.get("backfill") === "true";
  const sourcesParam = sp
    .get("sources")
    ?.split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  const parallelParam = sp.get("parallel");
  const parallel = parallelParam === null ? undefined : parallelParam !== "false";
  const concurrencyRaw = Number(sp.get("concurrency") ?? "");
  const concurrency =
    Number.isFinite(concurrencyRaw) && concurrencyRaw > 0
      ? Math.max(1, Math.min(8, Math.floor(concurrencyRaw)))
      : undefined;

  if (phase === "fetch") {
    const fetchRes = await syncFetchPhase(admin, {
      tier: tierParam,
      sources: sourcesParam?.length ? sourcesParam : undefined,
      pruneMode: pruneParam,
      parallel,
      concurrency,
    });
    return NextResponse.json({ ok: true, phase: "fetch", ms: Date.now() - started, ...fetchRes });
  }

  if (phase === "enrich") {
    const enrichRes = await syncEnrichPhase(admin, {
      batchSize,
      limit: Number(sp.get("limit") ?? "50") || 50,
    });
    return NextResponse.json({ ok: true, phase: "enrich", ms: Date.now() - started, ...enrichRes });
  }

  if (phase === "refresh") {
    const refresh = await refreshAllUsers(admin);
    return NextResponse.json({ ok: true, phase: "refresh", ms: Date.now() - started, ...refresh });
  }

  const sync = await syncOpportunities(admin, {
    tier: tierParam,
    sources: sourcesParam?.length ? sourcesParam : undefined,
    pruneMode: pruneParam,
    batchSize,
    backfill,
    backfillLimit,
    includeFallback,
    parallel,
    concurrency,
  });
  const refresh = await refreshAllUsers(admin);
  return NextResponse.json({ ok: true, ms: Date.now() - started, ...sync, ...refresh });
}
