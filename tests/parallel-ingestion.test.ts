import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { OpportunityInput } from "../src/lib/types";

describe("B1: parallel worker pool & per-domain politeness (T-B1.1)", () => {
  it("T-B1.1a: runWorkerPool caps concurrency and preserves input index order", async () => {
    const pool = (await import("../src/lib/sources/pool")) as {
      runWorkerPool: <T, R>(items: readonly T[], concurrency: number, worker: (item: T, idx: number) => Promise<R>) => Promise<R[]>;
    };

    let active = 0;
    let maxActive = 0;
    const t0 = Date.now();
    const results = await pool.runWorkerPool([10, 20, 30, 40], 2, async (item) => {
      active++;
      maxActive = Math.max(maxActive, active);
      await new Promise((r) => setTimeout(r, 40));
      active--;
      return item * 2;
    });
    const elapsed = Date.now() - t0;

    assert.equal(maxActive, 2);
    assert.deepEqual(results, [20, 40, 60, 80]);
    assert.ok(elapsed < 150, `expected concurrent execution < 150ms, got ${elapsed}ms`);
  });

  it("T-B1.1b: paceHost serializes same-host requests with >= gapMs while running distinct hosts concurrently", async () => {
    const polite = (await import("../src/lib/sources/polite")) as {
      paceHost: <T>(host: string, gapMs: number, run: () => Promise<T>) => Promise<T>;
      resetPolitePacingForTests: () => void;
    };
    polite.resetPolitePacingForTests();

    const sameHostEvents: Array<{ id: number; phase: "start" | "end"; at: number }> = [];
    const tSame0 = Date.now();
    await Promise.all([
      polite.paceHost("example.test", 60, async () => {
        sameHostEvents.push({ id: 1, phase: "start", at: Date.now() });
        await new Promise((r) => setTimeout(r, 20));
        sameHostEvents.push({ id: 1, phase: "end", at: Date.now() });
      }),
      polite.paceHost("example.test", 60, async () => {
        sameHostEvents.push({ id: 2, phase: "start", at: Date.now() });
        await new Promise((r) => setTimeout(r, 20));
        sameHostEvents.push({ id: 2, phase: "end", at: Date.now() });
      }),
    ]);
    const sameElapsed = Date.now() - tSame0;
    const firstEnd = sameHostEvents.find((e) => e.id === 1 && e.phase === "end")!.at;
    const secondStart = sameHostEvents.find((e) => e.id === 2 && e.phase === "start")!.at;
    assert.ok(secondStart - firstEnd >= 50, `expected >= ~60ms gap on same host, got ${secondStart - firstEnd}ms`);
    assert.ok(sameElapsed >= 90);

    // Distinct hosts run concurrently without waiting for each other
    const tDiff0 = Date.now();
    await Promise.all([
      polite.paceHost("alpha.test", 60, async () => new Promise((r) => setTimeout(r, 60))),
      polite.paceHost("beta.test", 60, async () => new Promise((r) => setTimeout(r, 60))),
    ]);
    const diffElapsed = Date.now() - tDiff0;
    assert.ok(diffElapsed < 110, `distinct hosts should run in parallel (< 110ms), got ${diffElapsed}ms`);
  });
});

describe("B1: checkpointed Arbeitnow & syncFetchPhase resume (T-B1.2 & T-B1.3)", () => {
  it("T-B1.2a: fetchArbeitnowWithCheckpoint pauses at cursor on budget hit and resumes without re-fetching page 1", async () => {
    const arb = (await import("../src/lib/sources/arbeitnow")) as {
      fetchArbeitnowWithCheckpoint: (
        pages?: number,
        opts?: {
          fetchJSON?: (url: string) => Promise<unknown>;
          budgetMs?: number;
          cursor?: string | null;
          paceMs?: number;
        },
      ) => Promise<{ items: OpportunityInput[]; nextCursor: string | null; partial?: boolean }>;
    };

    const fetchedPages: string[] = [];
    const makePage = (slug: string, title: string) => ({
      data: [
        {
          slug,
          company_name: "Acme",
          title,
          description: "<p>Build backend systems</p>",
          remote: true,
          url: `https://www.arbeitnow.com/jobs/${slug}`,
          tags: ["TypeScript"],
          job_types: ["Full-time"],
          location: "Remote",
          created_at: 1764000000,
        },
      ],
    });

    const mockFetch = async (url: string) => {
      fetchedPages.push(url);
      if (url.endsWith("page=1")) {
        await new Promise((r) => setTimeout(r, 25));
        return makePage("p1", "Backend Engineer");
      }
      if (url.endsWith("page=2")) return makePage("p2", "Frontend Engineer");
      return { data: [] };
    };

    const run1 = await arb.fetchArbeitnowWithCheckpoint(4, { fetchJSON: mockFetch, budgetMs: 15, paceMs: 0 });
    assert.equal(run1.items.length, 1);
    assert.equal(run1.partial, true);
    assert.equal(run1.nextCursor, "page:2");

    fetchedPages.length = 0;
    const run2 = await arb.fetchArbeitnowWithCheckpoint(4, {
      fetchJSON: mockFetch,
      budgetMs: 5_000,
      cursor: run1.nextCursor,
      paceMs: 0,
    });
    assert.deepEqual(
      fetchedPages,
      ["https://www.arbeitnow.com/api/job-board-api?page=2", "https://www.arbeitnow.com/api/job-board-api?page=3"],
      "resume must start at page=2 and never re-fetch page=1",
    );
    assert.equal(run2.items.length, 1);
    assert.equal(run2.partial, false);
    assert.equal(run2.nextCursor, null);
  });

  it("T-B1.2b & T-B1.3: syncFetchPhase saves cursor & skips prune on partial, resumes cleanly, and enforces route budget + last_good_count degrade guard", async () => {
    const { syncFetchPhase } = await import("../src/lib/sync");
    const { fetchAllSources } = (await import("../src/lib/sources")) as {
      fetchAllSources: (
        tier?: "fast" | "slow" | "all",
        onlySources?: string[],
        opts?: {
          parallel?: boolean;
          concurrency?: number;
          routeBudgetMs?: number;
          checkpoints?: Map<string, string | null>;
          sourceOverrides?: Record<string, (ctx: { cursor: string | null; budgetMs: number; deadlineAt: number }) => Promise<unknown>>;
        },
      ) => Promise<{
        items: OpportunityInput[];
        results: Array<{ source: string; ok: boolean; count: number; partial?: boolean; nextCursor?: string | null; skippedReason?: string }>;
      }>;
    };

    // T-B1.3a: Route budget deferral
    const deferredRun = await fetchAllSources("fast", ["remotive", "codeforces"], {
      parallel: true,
      concurrency: 1,
      routeBudgetMs: 15,
      sourceOverrides: {
        remotive: async () => {
          await new Promise((r) => setTimeout(r, 30));
          return [];
        },
        codeforces: async () => {
          throw new Error("codeforces should have been deferred by route budget");
        },
      },
    });
    const cfDeferred = deferredRun.results.find((r) => r.source === "codeforces");
    assert.equal(cfDeferred?.ok, true);
    assert.equal(cfDeferred?.partial, true);
    assert.equal(cfDeferred?.skippedReason, "route_budget_deferred");

    // T-B1.2b & T-B1.3b: syncFetchPhase checkpoint persistence, no partial prune, resume, and degrade baseline from sync_checkpoints
    const checkpointStore = new Map<string, { source_id: string; phase: string; cursor: string | null; last_success_at: string | null; last_good_count: number }>([
      ["remotive", { source_id: "remotive", phase: "fetch", cursor: null, last_success_at: "2026-11-26T00:00:00Z", last_good_count: 20 }],
    ]);
    const existingRows = [
      { id: "old-arb", source: "arbeitnow", external_id: "old-slug", description: "{}", source_hash: "h-old", updated_at: "2026-11-20T00:00:00Z" },
      { id: "old-rem", source: "remotive", external_id: "rem-old", description: "{}", source_hash: "h-rem", updated_at: "2026-11-20T00:00:00Z" },
    ];
    const upsertedItems: Array<Record<string, unknown>> = [];
    const deletedIds: string[] = [];

    const makeBuilder = (table: string) => {
      const b: Record<string, (...args: unknown[]) => unknown> = {
        insert: () => ({ select: () => ({ single: () => Promise.resolve({ data: { id: "run-b1" }, error: null }) }) }),
        select: () => b,
        in: () => b,
        overlaps: () => Promise.resolve({ data: [], error: null }),
        eq: () => {
          if (table === "sync_checkpoints") {
            return Promise.resolve({ data: [...checkpointStore.values()], error: null });
          }
          return b;
        },
        not: () => b,
        lt: () => Promise.resolve({ data: [], error: null }),
        order: () => b,
        limit: () => Promise.resolve({ data: [], error: null }), // Empty sync_runs so degrade guard MUST use sync_checkpoints.last_good_count!
        range: () => Promise.resolve({ data: existingRows, error: null }),
        update: () => ({ eq: () => Promise.resolve({ error: null }), in: () => Promise.resolve({ error: null }) }),
        upsert: (...args: unknown[]) => {
          const rows = (Array.isArray(args[0]) ? args[0] : [args[0]]) as Array<Record<string, unknown>>;
          if (table === "sync_checkpoints") {
            for (const row of rows) {
              checkpointStore.set(String(row.source_id), row as never);
            }
          } else if (table === "opportunities") {
            upsertedItems.push(...rows);
          }
          return Promise.resolve({ error: null });
        },
        delete: () => {
          const del: Record<string, unknown> = {
            then: (resolve: (v: unknown) => void) => resolve({ error: null }),
            in: (...args: unknown[]) => {
              if (table === "opportunities") deletedIds.push(...(args[1] as string[]));
              return del;
            },
            not: () => del,
            is: () => del,
            eq: () => del,
            lt: () => Promise.resolve({ error: null }),
          };
          return del;
        },
      };
      return b;
    };
    const mockAdmin = { from: (t: string) => makeBuilder(t) } as never;

    const job1: OpportunityInput = {
      source: "arbeitnow",
      external_id: "slug-1",
      category: "jobs",
      title: "Backend Engineer",
      organization: "Acme",
      description: "Build APIs",
      url: "https://www.arbeitnow.com/jobs/slug-1",
      logo_url: null,
      location: "Remote",
      is_remote: true,
      is_free: true,
      cost_kind: "free_to_apply",
      deadline_state: "rolling",
      reward: null,
      tags: ["node"],
      starts_at: null,
      ends_at: null,
      deadline: null,
      posted_at: "2026-11-26T00:00:00Z",
    };

    // Pass 1: arbeitnow returns partial with nextCursor="page:2"; remotive returns 0 (degraded vs last_good_count=20)
    let passedCursorToArb: string | null = "unset";
    const pass1 = await (syncFetchPhase as unknown as (a: unknown, o: Record<string, unknown>) => Promise<{ results: Array<Record<string, unknown>> }>)(
      mockAdmin,
      {
        tier: "fast",
        sources: ["arbeitnow", "remotive"],
        pruneMode: "immediate",
        parallel: true,
        fetchOverride: async (checkpoints: Map<string, string | null>) => {
          passedCursorToArb = checkpoints.get("arbeitnow") ?? null;
          return {
            items: [job1],
            results: [
              { source: "arbeitnow", ok: true, count: 1, partial: true, nextCursor: "page:2" },
              { source: "remotive", ok: true, count: 0 },
            ],
          };
        },
      },
    );

    assert.equal(passedCursorToArb, null);
    assert.equal(checkpointStore.get("arbeitnow")?.cursor, "page:2");
    assert.equal(deletedIds.includes("old-arb"), false, "partial arbeitnow must NOT prune old-arb");
    assert.equal(deletedIds.includes("old-rem"), false, "remotive degraded vs sync_checkpoints.last_good_count=20 must NOT prune old-rem");
    assert.equal(pass1.results.find((r) => r.source === "remotive")?.degraded, true);

    // Pass 2: arbeitnow resumes from saved cursor="page:2" under pruneMode="immediate" — must NOT prune old-arb (tail slice) and clears cursor
    const job2: OpportunityInput = { ...job1, external_id: "slug-2", url: "https://www.arbeitnow.com/jobs/slug-2" };
    await (syncFetchPhase as unknown as (a: unknown, o: Record<string, unknown>) => Promise<unknown>)(mockAdmin, {
      tier: "fast",
      sources: ["arbeitnow"],
      pruneMode: "immediate",
      parallel: false, // also exercises legacy sequential fallback flag
      fetchOverride: async (checkpoints: Map<string, string | null>) => {
        passedCursorToArb = checkpoints.get("arbeitnow") ?? null;
        return {
          items: [job2],
          results: [{ source: "arbeitnow", ok: true, count: 1, partial: false, nextCursor: null }],
        };
      },
    });

    assert.equal(passedCursorToArb, "page:2", "second run must receive saved cursor=page:2");
    assert.equal(checkpointStore.get("arbeitnow")?.cursor, null, "completed source clears cursor");
    assert.equal(deletedIds.includes("old-arb"), false, "resumed tail run must NOT prune pages from earlier run");
    assert.equal(upsertedItems.length, 2);

    // Pass 3: full un-resumed run records last_good_count cleanly
    await (syncFetchPhase as unknown as (a: unknown, o: Record<string, unknown>) => Promise<unknown>)(mockAdmin, {
      tier: "fast",
      sources: ["arbeitnow"],
      pruneMode: "window",
      parallel: true,
      fetchOverride: async () => ({
        items: [job1, job2],
        results: [{ source: "arbeitnow", ok: true, count: 2, partial: false, nextCursor: null }],
      }),
    });
    assert.equal(checkpointStore.get("arbeitnow")?.last_good_count, 2);
  });
});
