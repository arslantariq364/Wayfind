import { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, CheckCircle, Warning, XCircle, Clock, Database, WarningOctagon, ArrowsClockwise } from "@phosphor-icons/react/dist/ssr";
import { isAdminUser } from "@/lib/admin-auth";
import { fetchSystemHealthData, type SourceHealthMetric } from "@/lib/admin-health";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Data Quality & Ingestion Health | Wayfind Admin",
  description: "Monitor data freshness, source health, and Pakistan eligibility coverage across external ingestion pipelines.",
};

function formatIso(iso: string | null | undefined): string {
  if (!iso) return "Never";
  try {
    const d = new Date(iso);
    return d.toLocaleString("en-GB", {
      dateStyle: "short",
      timeStyle: "short",
      timeZone: "Asia/Karachi",
    }) + " PKT";
  } catch {
    return iso;
  }
}

function StatusBadge({ status }: { status: SourceHealthMetric["status"] }) {
  if (status === "healthy") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 text-[11px] max-lg:text-xs font-semibold text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
        <CheckCircle size={12} weight="fill" /> Healthy
      </span>
    );
  }
  if (status === "degraded") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-danger/12 px-2 py-0.5 text-[11px] max-lg:text-xs font-semibold text-danger">
        <XCircle size={12} weight="fill" /> Degraded
      </span>
    );
  }
  if (status === "stale") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-warn/12 px-2 py-0.5 text-[11px] max-lg:text-xs font-semibold text-warn">
        <Warning size={12} weight="fill" /> Stale (&gt;48h)
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-surface-raised px-2 py-0.5 text-[11px] max-lg:text-xs font-semibold text-fg-subtle">
      <Clock size={12} /> Pending
    </span>
  );
}

export default async function AdminHealthDashboard() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Access Control: restrict to verified administrators
  if (!user || !isAdminUser(user)) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-danger/10 text-danger">
          <WarningOctagon size={32} weight="duotone" />
        </div>
        <h1 className="mt-4 text-xl font-bold tracking-tight text-fg">Admin Access Required</h1>
        <p className="mt-2 text-sm text-fg-muted">
          This system health and data quality dashboard is restricted to authorized platform administrators.
          {user ? ` Signed in as ${user.email}.` : " Please sign in with an administrator account."}
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 rounded-xl border border-border px-4 py-2 text-sm font-medium text-fg hover:bg-surface-raised"
          >
            <ArrowLeft size={16} /> Return to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  let healthData;
  let loadError: string | null = null;
  try {
    const admin = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : supabase;
    healthData = await fetchSystemHealthData(admin);
  } catch (err) {
    loadError = err instanceof Error ? err.message : String(err);
  }

  if (loadError || !healthData) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <div className="rounded-2xl border border-danger/25 bg-danger/8 p-6 text-center">
          <XCircle size={36} className="mx-auto text-danger" weight="duotone" />
          <h2 className="mt-3 text-lg font-bold text-fg">Failed to load data quality metrics</h2>
          <p className="mt-1 text-sm text-fg-muted">{loadError ?? "An unexpected database error occurred."}</p>
          <Link
            href="/dashboard/admin/health"
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-danger px-4 py-2 text-xs font-semibold text-white hover:bg-danger/90"
          >
            <ArrowsClockwise size={14} /> Retry Query
          </Link>
        </div>
      </div>
    );
  }

  const {
    totalOpportunities,
    totalActive,
    totalExpired,
    totalDuplicates,
    overallPakistanCoveragePct,
    sources,
    recentSyncRuns,
  } = healthData;

  const healthySources = sources.filter((s) => s.status === "healthy").length;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-6">
        <div>
          <div className="flex items-center gap-2">
            <Link
              href="/dashboard"
              className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg border border-border text-fg-subtle lg:size-8 hover:bg-surface-raised hover:text-fg"
              title="Back to portal"
            >
              <ArrowLeft size={16} />
            </Link>
            <h1 className="text-xl font-bold tracking-tight text-fg sm:text-2xl">Data Quality &amp; Source Health</h1>
          </div>
          <p className="mt-1 text-sm text-fg-muted">
            Real-time database metrics for ingestion pipelines, Pakistan eligibility coverage, and listings verification.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-fg-subtle">
          <Database size={16} />
          <span>Last computed: {formatIso(healthData.timestamp)}</span>
        </div>
      </div>

      {/* Top Metric Cards */}
      <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-5">
        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-fg-subtle">Total Listings</p>
          <p className="mt-2 text-2xl font-bold text-fg">{totalOpportunities.toLocaleString()}</p>
          <p className="mt-1 text-xs text-fg-muted">
            <span className="font-semibold text-emerald-600 dark:text-emerald-400">{totalActive.toLocaleString()}</span> active
            {" · "}
            <span className="text-fg-subtle">{totalExpired.toLocaleString()} expired</span>
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-fg-subtle">PK Eligibility</p>
          <p className="mt-2 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {overallPakistanCoveragePct}%
          </p>
          <p className="mt-1 text-xs text-fg-muted">Explicitly confirmed open</p>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-fg-subtle">Active Sources</p>
          <p className="mt-2 text-2xl font-bold text-fg">
            {healthySources} <span className="text-sm font-normal text-fg-subtle">/ {sources.length}</span>
          </p>
          <p className="mt-1 text-xs text-fg-muted">
            {sources.length - healthySources > 0 ? `${sources.length - healthySources} need review` : "All sources healthy"}
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-fg-subtle">Cross-Source Dupes</p>
          <p className="mt-2 text-2xl font-bold text-fg">{totalDuplicates.toLocaleString()}</p>
          <p className="mt-1 text-xs text-fg-muted">Consolidated by canonical keys</p>
        </div>

        <div className="col-span-2 rounded-2xl border border-border bg-surface p-4 sm:col-span-4 lg:col-span-1">
          <p className="text-xs font-medium uppercase tracking-wider text-fg-subtle">Recent Sync Runs</p>
          <p className="mt-2 text-2xl font-bold text-fg">{recentSyncRuns.length}</p>
          <p className="mt-1 text-xs text-fg-muted">Recorded ingestion events</p>
        </div>
      </div>

      {/* Sources Health Table */}
      <div className="mt-8">
        <h2 className="text-lg font-bold tracking-tight text-fg">Ingestion Sources Breakdown</h2>
        <p className="text-xs text-fg-muted">Detailed ingestion status, coverage, and freshness per registered source.</p>

        <div className="mt-4 overflow-x-auto rounded-2xl border border-border bg-surface">
          <table className="w-full max-lg:min-w-[720px] text-left text-xs max-lg:[&_td]:whitespace-nowrap max-lg:[&_th]:whitespace-nowrap">
            <thead className="border-b border-border bg-surface-raised/50 text-[11px] font-semibold uppercase tracking-wider text-fg-subtle">
              <tr>
                <th className="px-4 py-3">Source</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">Last Sync</th>
                <th className="px-3 py-3">Active / Expired</th>
                <th className="px-3 py-3">PK Open Rate</th>
                <th className="px-3 py-3">Dupes</th>
                <th className="px-3 py-3">Failed / Blocked</th>
                <th className="px-4 py-3">Freshness (Newest Seen)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {sources.map((s) => (
                <tr key={s.sourceId} className="hover:bg-surface-raised/30 transition-colors">
                  <td className="px-4 py-3 font-semibold text-fg">
                    {s.sourceLabel}
                    <span className="block text-[10px] font-mono text-fg-subtle">{s.sourceId}</span>
                  </td>
                  <td className="px-3 py-3">
                    <StatusBadge status={s.status} />
                  </td>
                  <td className="px-3 py-3 text-fg-muted">
                    {formatIso(s.lastSuccessAt)}
                  </td>
                  <td className="px-3 py-3">
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">{s.activeCount}</span>
                    <span className="text-fg-subtle"> / {s.expiredCount}</span>
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-1.5">
                      <div className="h-1.5 w-12 rounded-full bg-border overflow-hidden">
                        <div
                          className="h-full bg-emerald-500 rounded-full"
                          style={{ width: `${Math.min(100, s.pakistanCoveragePct)}%` }}
                        />
                      </div>
                      <span className="font-medium text-fg">{s.pakistanCoveragePct}%</span>
                    </div>
                    <span className="text-[10px] text-fg-subtle">
                      ({s.pakistanEligibleCount} yes · {s.pakistanRestrictedCount} no)
                    </span>
                  </td>
                  <td className="px-3 py-3 text-fg-muted">
                    {s.duplicatesCount}
                  </td>
                  <td className="px-3 py-3">
                    {s.failedImportsCount > 0 ? (
                      <span className="font-semibold text-danger">{s.failedImportsCount}</span>
                    ) : (
                      <span className="text-fg-subtle">0</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-fg-muted">
                    {s.newestLastSeenAt ? formatIso(s.newestLastSeenAt) : "Never recorded"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Sync Runs History */}
      <div className="mt-10">
        <h2 className="text-lg font-bold tracking-tight text-fg">Recent Ingestion Telemetry</h2>
        <p className="text-xs text-fg-muted">Execution logs from periodic background sync runs.</p>

        {recentSyncRuns.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-border p-8 text-center">
            <Clock size={28} className="mx-auto text-fg-subtle" />
            <p className="mt-2 text-sm font-medium text-fg">No recent sync runs recorded</p>
            <p className="mt-1 text-xs text-fg-muted">Trigger a sync via cron or API to generate ingestion telemetry.</p>
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-2xl border border-border bg-surface">
            <table className="w-full max-lg:min-w-[720px] text-left text-xs max-lg:[&_td]:whitespace-nowrap max-lg:[&_th]:whitespace-nowrap">
              <thead className="border-b border-border bg-surface-raised/50 text-[11px] font-semibold uppercase tracking-wider text-fg-subtle">
                <tr>
                  <th className="px-4 py-3">Run ID</th>
                  <th className="px-3 py-3">Started At</th>
                  <th className="px-3 py-3">Duration</th>
                  <th className="px-3 py-3">Upserted</th>
                  <th className="px-3 py-3">Pruned</th>
                  <th className="px-4 py-3">Status / Errors</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {recentSyncRuns.map((r) => (
                  <tr key={r.id} className="hover:bg-surface-raised/30 transition-colors">
                    <td className="px-4 py-3 font-mono text-[11px] text-fg-subtle">{r.id.slice(0, 8)}...</td>
                    <td className="px-3 py-3 text-fg-muted">{formatIso(r.startedAt)}</td>
                    <td className="px-3 py-3 text-fg-muted">
                      {r.durationSeconds !== null ? `${r.durationSeconds}s` : "Running..."}
                    </td>
                    <td className="px-3 py-3 font-semibold text-emerald-600 dark:text-emerald-400">
                      +{r.upserted}
                    </td>
                    <td className="px-3 py-3 text-fg-subtle">-{r.removed}</td>
                    <td className="px-4 py-3">
                      {r.errors.length > 0 ? (
                        <span className="inline-flex items-center gap-1 text-danger font-medium">
                          <XCircle size={14} weight="fill" /> {r.errors.length} errors
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                          <CheckCircle size={14} weight="fill" /> Successful
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
