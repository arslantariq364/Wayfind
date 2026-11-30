import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { opportunityChips, opportunityTiming } from "../src/lib/opportunity-facts";
import { listCategory, getTopMatches } from "../src/lib/queries";
import { syncFetchPhase, syncEnrichPhase } from "../src/lib/sync";
import type { Opportunity, OpportunityInput, Profile } from "../src/lib/types";

function makeProfile(overrides: Partial<Profile> = {}): Profile {
  return {
    id: "user-1",
    email: "student@example.pk",
    full_name: "Ali",
    avatar_url: null,
    avatar_preset: null,
    user_type: "student",
    headline: "BSCS Student",
    current_level: "undergraduate",
    education: "BS Computer Science",
    goals: "Software engineering internship",
    location: "Lahore",
    country: "Pakistan",
    open_to_remote: true,
    skills: ["python", "typescript"],
    interests: ["ai", "web"],
    preferred_categories: ["hackathons", "jobs", "courses"],
    experience: [],
    resume_path: null,
    resume_summary: null,
    ai_profile: null,
    onboarded: true,
    plan: "free",
    email_notifications: false,
    created_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

describe("opportunity-facts timing & cost_kind", () => {
  it("curated Chevening fixture never produces Open now and asks to check official page", () => {
    const t = opportunityTiming({
      category: "scholarships",
      source: "curated",
      starts_at: null,
      ends_at: null,
      deadline: null,
      deadline_state: "check_source",
      reward: "Fully funded",
      is_free: true,
      cost_kind: "free_programme",
      posted_at: null,
    });
    assert.notEqual(t.status, "Open now");
    assert.ok(t.primary.includes("Deadline not listed") || t.secondary?.includes("official page"));
  });

  it("workModeLabel shows On-site for non-remote international jobs & internships and Remote for remote roles", async () => {
    const { workModeLabel } = (await import("../src/lib/opportunity-facts")) as {
      workModeLabel: (o: {
        category: Opportunity["category"];
        source: string;
        is_remote: boolean;
        location: string | null;
      }) => "Remote" | "On-site" | null;
    };

    assert.equal(
      workModeLabel({ category: "jobs", source: "arbeitnow", is_remote: false, location: "Berlin, Germany" }),
      "On-site",
    );
    assert.equal(
      workModeLabel({ category: "internships", source: "arbeitnow", is_remote: false, location: "Tokyo" }),
      "On-site",
    );
    assert.equal(
      workModeLabel({ category: "jobs", source: "curated", is_remote: false, location: "Lahore, Pakistan" }),
      null,
      "Pakistan local jobs are not international on-site",
    );
    assert.equal(
      workModeLabel({ category: "jobs", source: "arbeitnow", is_remote: false, location: "Munich (Hybrid)" }),
      null,
      "Hybrid must not be mislabeled On-site",
    );
    assert.equal(
      workModeLabel({ category: "events", source: "gdg", is_remote: false, location: "London, UK" }),
      null,
      "Events must not get job On-site badge",
    );
    assert.equal(
      workModeLabel({ category: "jobs", source: "himalayas", is_remote: true, location: "Worldwide" }),
      "Remote",
    );
    assert.equal(
      workModeLabel({ category: "jobs", source: "remotive", is_remote: true, location: "Remote" }),
      null,
    );
  });

  it("opportunityChips never labels free_to_apply job as Free", () => {
    const chips = opportunityChips({
      category: "jobs",
      source: "remotive",
      starts_at: null,
      ends_at: null,
      deadline: null,
      reward: null,
      is_free: true,
      cost_kind: "free_to_apply",
      posted_at: "2026-11-20T00:00:00Z",
    });
    assert.equal(chips.some((c) => c.kind === "cost" && c.text === "Free"), false);
  });

  it("sourceLabel formats registered sources and isRestrictedRegion detects open_to_pakistan=no", async () => {
    const facts = await import("../src/lib/opportunity-facts");
    assert.equal(typeof (facts as Record<string, unknown>).sourceLabel, "function");
    assert.equal((facts as { sourceLabel: (s: string) => string }).sourceLabel("remotive"), "Remotive");
    assert.equal((facts as { sourceLabel: (s: string) => string }).sourceLabel("mslearn"), "Microsoft Learn");
    assert.equal(typeof (facts as Record<string, unknown>).isRestrictedRegion, "function");
    assert.equal((facts as { isRestrictedRegion: (o: { open_to_pakistan?: string }) => boolean }).isRestrictedRegion({ open_to_pakistan: "no" }), true);
    assert.equal((facts as { isRestrictedRegion: (o: { open_to_pakistan?: string }) => boolean }).isRestrictedRegion({ open_to_pakistan: "yes" }), false);
  });
});

describe("queries listCategory & getTopMatches", () => {
  it("listCategory filters free by cost_kind=free_programme and counts past 1500 with DB range", async () => {
    const filtersSeen: Array<{ op: string; args: unknown[] }> = [];
    const fakeOpp: Opportunity = {
      id: "opp-1",
      source: "mslearn",
      external_id: "ms-1",
      category: "courses",
      title: "Azure AI Fundamentals",
      organization: "Microsoft Learn",
      description: "Free AI course",
      url: "https://learn.microsoft.com/1",
      logo_url: null,
      location: "Online",
      is_remote: true,
      is_free: true,
      cost_kind: "free_programme",
      deadline_state: "rolling",
      open_to_pakistan: "yes",
      reward: "Badge",
      tags: ["ai", "cloud"],
      starts_at: null,
      ends_at: null,
      deadline: null,
      posted_at: null,
      created_at: "2026-11-25T00:00:00Z",
    };

    const builder: Record<string, (...args: unknown[]) => unknown> = {
      select: (...args: unknown[]) => {
        filtersSeen.push({ op: "select", args });
        return builder;
      },
      eq: (...args: unknown[]) => {
        filtersSeen.push({ op: "eq", args });
        return builder;
      },
      or: (...args: unknown[]) => {
        filtersSeen.push({ op: "or", args });
        return builder;
      },
      order: (...args: unknown[]) => {
        filtersSeen.push({ op: "order", args });
        return builder;
      },
      range: (...args: unknown[]) => {
        filtersSeen.push({ op: "range", args });
        return Promise.resolve({ data: [fakeOpp], count: 1650, error: null });
      },
      limit: (...args: unknown[]) => {
        filtersSeen.push({ op: "limit", args });
        return Promise.resolve({ data: [fakeOpp], count: 1650, error: null });
      },
    };

    const mockSupabase = { from: () => builder } as never;
    const res = await listCategory(mockSupabase, makeProfile(), "courses", { free: true, sort: "newest", page: 1 });

    assert.equal(res.total, 1);
    assert.ok(filtersSeen.some((f) => f.op === "eq" && f.args[0] === "cost_kind" && f.args[1] === "free_programme"));
    assert.ok(filtersSeen.some((f) => f.op === "order"));
    assert.ok(filtersSeen.some((f) => f.op === "range"));
  });

  it("getTopMatches excludes open_to_pakistan = no", async () => {
    const blocked: Opportunity = {
      id: "opp-daad",
      source: "curated",
      external_id: "daad-rise",
      category: "research",
      title: "DAAD RISE Germany",
      organization: "DAAD",
      description: "US/CA/UK/IE only",
      url: "https://www.daad.de/rise/en/",
      logo_url: null,
      location: "Germany",
      is_remote: false,
      is_free: true,
      cost_kind: "free_programme",
      deadline_state: "check_source",
      open_to_pakistan: "no",
      reward: "Stipend",
      tags: ["research"],
      starts_at: null,
      ends_at: null,
      deadline: null,
      posted_at: null,
      created_at: "2026-11-25T00:00:00Z",
    };

    const builder: Record<string, (...args: unknown[]) => unknown> = {
      select: () => builder,
      eq: () => builder,
      order: () => builder,
      limit: () => Promise.resolve({ data: [{ score: 85, reasons: ["Research"], opportunity: blocked }], error: null }),
    };

    const res = await getTopMatches({ from: () => builder } as never, "user-1", 60, makeProfile());
    assert.equal(res.length, 0);
  });

  it("agent search_opportunities free_only filters by cost_kind=free_programme", async () => {
    const { createWayfindTools } = await import("../src/lib/agent/tools");
    const eqFilters: Array<[string, unknown]> = [];
    const builder: Record<string, (...args: unknown[]) => unknown> = {
      select: () => builder,
      or: () => builder,
      limit: () => builder,
      in: () => builder,
      eq: (...args: unknown[]) => {
        eqFilters.push([String(args[0]), args[1]]);
        return builder;
      },
      then: (...args: unknown[]) => (args[0] as (v: unknown) => void)({ data: [], error: null }),
    };
    const tools = createWayfindTools({ supabase: { from: () => builder } as never, profile: makeProfile() });
    const searchTool = tools.find((t) => t.name === "search_opportunities");
    assert.ok(searchTool, "search_opportunities tool should exist");
    await searchTool.invoke({ free_only: true });
    assert.equal(
      eqFilters.some(([c, v]) => c === "cost_kind" && v === "free_programme"),
      true,
      "agent free_only must filter cost_kind=free_programme",
    );
    assert.equal(
      eqFilters.some(([c]) => c === "is_free"),
      false,
      "agent free_only must not filter is_free",
    );
  });
});

describe("syncFetchPhase & syncEnrichPhase", () => {
  it("updates changed deadline on existing row, skips Gemini when hash unchanged, and does not prune on empty degraded fetch", async () => {
    const existingRows = [
      {
        id: "row-1",
        source: "devpost",
        external_id: "dp-1",
        description: "{}",
        source_hash: "old-hash",
        updated_at: "2026-11-26T00:00:00Z",
        last_seen_at: "2026-11-26T00:00:00Z",
        enrichment_source: "gemini",
      },
      {
        id: "row-2",
        source: "remotive",
        external_id: "rem-1",
        description: "{}",
        source_hash: "same",
        updated_at: "2026-11-25T00:00:00Z",
        last_seen_at: "2026-11-25T00:00:00Z",
        enrichment_source: "gemini",
      },
    ];

    const upsertedRows: unknown[] = [];
    const deletedFilters: unknown[] = [];

    const makeBuilder = (table: string) => {
      const b: Record<string, (...args: unknown[]) => unknown> = {
        insert: () => ({ select: () => ({ single: () => Promise.resolve({ data: { id: "run-1" }, error: null }) }) }),
        select: () => b,
        in: () => b,
        overlaps: () => Promise.resolve({ data: [], error: null }),
        eq: (...args: unknown[]) => {
          if (table === "sync_runs") return b;
          deletedFilters.push({ table, eq: args });
          return b;
        },
        not: () => b,
        lt: () => Promise.resolve({ data: [], error: null }),
        order: () => b,
        limit: () => Promise.resolve({
          data: table === "sync_runs" ? [{ results: { results: [{ source: "remotive", ok: true, count: 40, degraded: false }] } }] : [],
          error: null,
        }),
        range: () => Promise.resolve({ data: existingRows, error: null }),
        update: () => ({ in: () => Promise.resolve({ error: null }), eq: () => Promise.resolve({ error: null }) }),
        upsert: (...args: unknown[]) => {
          const rows = args[0] as unknown[];
          upsertedRows.push(...rows);
          return Promise.resolve({ error: null });
        },
        delete: () => {
          const del: Record<string, unknown> = {
            then: (resolve: (v: unknown) => void) => resolve({ error: null }),
            in: (...a: unknown[]) => {
              deletedFilters.push({ table, in: a });
              return del;
            },
            not: () => del,
            is: () => del,
            eq: (...a: unknown[]) => {
              deletedFilters.push({ table, eq: a });
              return del;
            },
            lt: () => Promise.resolve({ error: null }),
          };
          return del;
        },
      };
      return b;
    };

    const mockAdmin = { from: (t: string) => makeBuilder(t) } as never;

    const changedItem: OpportunityInput = {
      source: "devpost",
      external_id: "dp-1",
      category: "hackathons",
      title: "AI Hack",
      organization: "Org",
      description: "Build",
      url: "https://devpost.com/1",
      logo_url: null,
      location: "Online",
      is_remote: true,
      is_free: true,
      reward: "$1000",
      tags: ["ai"],
      starts_at: "2026-12-01T00:00:00Z",
      ends_at: "2026-12-20T23:59:00Z",
      deadline: "2026-12-20T23:59:00Z",
      posted_at: null,
    };

    // Remotive returns 0 (degraded compared to 40) -> must NOT delete row-2
    const fetchResult = await syncFetchPhase(mockAdmin, {
      tier: "fast",
      pruneMode: "immediate",
      fetchOverride: async () => ({
        items: [changedItem],
        results: [
          { source: "devpost", ok: true, count: 1 },
          { source: "remotive", ok: true, count: 0 },
        ],
      }),
    });

    assert.equal(fetchResult.updatedCount, 1);
    assert.equal(upsertedRows.length, 1);
    const remotiveRes = fetchResult.results.find((r) => r.source === "remotive");
    assert.equal(remotiveRes?.degraded, true);
    assert.equal(
      deletedFilters.some((d) => JSON.stringify(d).includes("row-2")),
      false,
      "degraded remotive fetch must not prune row-2",
    );

    // Enrich phase with 0 pending rows makes 0 Gemini calls
    const enrichResult = await syncEnrichPhase(mockAdmin, { batchSize: 10 });
    assert.equal(enrichResult.geminiApiCalls, 0);
  });

  it("Task 8: unchanged hash preserves description/tags while updating dedupe_keys; fresh DB degrades safely; duplicate loser deleted; enrich uses source_description", async () => {
    const { computeSourceHash } = await import("../src/lib/opportunity-trust");
    const unchangedItem: OpportunityInput = {
      source: "remotive",
      external_id: "rem-same",
      category: "jobs",
      title: "Backend Engineer",
      organization: "Acme",
      description: "Raw fetcher description",
      url: "https://remotive.com/jobs/1",
      logo_url: null,
      location: "Worldwide",
      is_remote: true,
      is_free: true,
      cost_kind: "free_to_apply",
      reward: "$100k",
      tags: ["node"],
      starts_at: null,
      ends_at: null,
      deadline: null,
      posted_at: "2026-11-20T00:00:00Z",
    };
    const sameHash = computeSourceHash(unchangedItem);

    // 5 existing curated rows + 5 existing arbeidnow rows + 1 unchanged remotive row + 1 duplicate loser sharing remotive's URL key
    const existingRows = [
      {
        id: "rem-row",
        source: "remotive",
        external_id: "rem-same",
        description: JSON.stringify({ summary: "Existing Gemini summary" }),
        source_hash: sameHash,
        updated_at: "2026-11-25T00:00:00Z",
        last_seen_at: "2026-11-25T00:00:00Z",
        enrichment_source: "gemini",
        dedupe_keys: [],
      },
      {
        id: "dup-loser",
        source: "arbeitnow",
        external_id: "arb-dup",
        description: "{}",
        source_hash: "h-dup",
        updated_at: "2026-11-25T00:00:00Z",
        last_seen_at: "2026-11-25T00:00:00Z",
        enrichment_source: "rule_fallback",
        dedupe_keys: ["dup-key-1"],
      },
      ...Array.from({ length: 5 }, (_, idx) => ({
        id: `arb-${idx}`,
        source: "arbeitnow",
        external_id: `arb-${idx}`,
        description: "{}",
        source_hash: `h-${idx}`,
        updated_at: "2026-11-20T00:00:00Z",
        last_seen_at: "2026-11-20T00:00:00Z",
        enrichment_source: "gemini",
        dedupe_keys: [],
      })),
      ...Array.from({ length: 5 }, (_, idx) => ({
        id: `cur-${idx}`,
        source: "curated",
        external_id: `cur-${idx}`,
        description: "{}",
        source_hash: `c-${idx}`,
        updated_at: "2026-11-20T00:00:00Z",
        last_seen_at: "2026-11-20T00:00:00Z",
        enrichment_source: "gemini",
        dedupe_keys: [],
      })),
    ];

    const updatedPayloads: Array<{ id?: string; data: Record<string, unknown> }> = [];
    const deletedIds: string[] = [];
    const reassignedTables: string[] = [];

    const makeBuilder = (table: string) => {
      const b: Record<string, (...args: unknown[]) => unknown> = {
        insert: () => ({ select: () => ({ single: () => Promise.resolve({ data: { id: "run-2" }, error: null }) }) }),
        select: () => b,
        in: () => b,
        overlaps: () => Promise.resolve({ data: [{ id: "dup-loser", source: "arbeitnow", external_id: "arb-dup", dedupe_keys: ["dup-key-1"] }], error: null }),
        eq: () => {
          if (table === "saved_opportunities") {
            return Promise.resolve({ data: [{ user_id: "u1", status: "saved" }], error: null });
          }
          if (table === "user_matches" || table === "notifications" || table === "ai_insights") {
            return Promise.resolve({ data: [], error: null });
          }
          return b;
        },
        not: () => b,
        lt: () => Promise.resolve({ data: [], error: null }),
        order: () => b,
        limit: () => Promise.resolve({ data: [], error: null }), // Fresh DB: no sync_runs history!
        range: () => Promise.resolve({ data: existingRows, error: null }),
        update: (...args: unknown[]) => {
          const data = args[0] as Record<string, unknown>;
          return {
            in: () => {
              updatedPayloads.push({ data });
              return Promise.resolve({ error: null });
            },
            eq: (_col: string, val: string) => {
              updatedPayloads.push({ id: val, data });
              return Promise.resolve({ error: null });
            },
          };
        },
        upsert: (...args: unknown[]) => {
          if (table !== "opportunities") reassignedTables.push(table);
          const rows = args[0] as unknown[];
          void rows;
          return Promise.resolve({ error: null });
        },
        delete: () => {
          const del: Record<string, unknown> = {
            then: (resolve: (v: unknown) => void) => resolve({ error: null }),
            in: (_col: string, ids: string[]) => {
              if (table === "opportunities") deletedIds.push(...ids);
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

    const res = await syncFetchPhase(mockAdmin, {
      tier: "fast",
      pruneMode: "immediate",
      fetchOverride: async () => ({
        items: [unchangedItem],
        results: [
          { source: "remotive", ok: true, count: 1 },
          { source: "arbeitnow", ok: true, count: 0 }, // Empty on fresh DB with 6 existing rows -> degraded!
          { source: "curated", ok: true, count: 0 }, // Empty curated with 5 existing rows -> must NOT delete!
        ],
      }),
    });

    // 1. Unchanged hash must update last_seen_at/dedupe_keys/raw_sources without marking pending or overwriting description
    const remUpdate = updatedPayloads.find((p) => p.id === "rem-row");
    assert.ok(remUpdate, "unchanged row should be updated with metadata/heartbeat");
    assert.equal("enrichment_source" in remUpdate.data, false, "must not reset enrichment_source");
    assert.equal("description" in remUpdate.data, false, "must not overwrite enriched description");
    assert.ok(Array.isArray(remUpdate.data.dedupe_keys) && (remUpdate.data.dedupe_keys as string[]).length > 0);

    // 2. Fresh DB without sync_runs falls back to DB count -> arbeitnow marked degraded & not pruned
    const arbRes = res.results.find((r) => r.source === "arbeitnow");
    assert.equal(arbRes?.degraded, true);
    assert.equal(deletedIds.includes("arb-0"), false, "degraded arbeitnow must not prune on fresh DB");

    // 3. Empty curated must not delete existing curated rows
    assert.equal(deletedIds.includes("cur-0"), false, "empty curated must not delete existing curated rows");

    // 4. Duplicate loser sharing dedupe_keys is deleted after reassignment
    assert.equal(deletedIds.includes("dup-loser"), true, "duplicate loser should be deleted");
    assert.ok(reassignedTables.includes("saved_opportunities"), "should reassign saved_opportunities before deleting loser");
  });

  it("Task 8: syncEnrichPhase passes source_description (not structured JSON) to enrichment", async () => {
    const capturedDescriptions: Array<string | null> = [];
    const pendingRow = {
      id: "pending-1",
      source: "devpost",
      category: "hackathons",
      title: "Global Hack",
      organization: "Devpost",
      description: JSON.stringify({ summary: "STRUCTURED_JSON_ENVELOPE" }),
      source_description: "RAW_FETCHER_TEXT_FOR_GEMINI",
      location: "Online",
      is_remote: true,
      is_free: true,
      cost_kind: "free_programme",
      open_to_pakistan: "yes",
      reward: "$5000",
      tags: ["ai"],
      enrichment_source: "pending",
    };

    const makeBuilder = () => {
      const b: Record<string, (...args: unknown[]) => unknown> = {
        select: () => b,
        eq: () => b,
        order: () => b,
        limit: () => Promise.resolve({ data: [pendingRow], error: null }),
        update: (...args: unknown[]) => {
          const data = args[0] as Record<string, unknown>;
          return {
            eq: () => {
              if (typeof data.description === "string") capturedDescriptions.push(data.description);
              return Promise.resolve({ error: null });
            },
          };
        },
      };
      return b;
    };

    let receivedInputDesc: string | null = null;
    await syncEnrichPhase({ from: () => makeBuilder() } as never, {
      batchSize: 5,
      enrichBatchOverride: async (items) => {
        receivedInputDesc = items[0]?.description ?? null;
        return {
          batchSize: 5,
          totalBatches: 1,
          geminiApiCalls: 0,
          geminiBatchesSucceeded: 0,
          geminiEnriched: 0,
          fallbackEnriched: 1,
          quotaStopped: false,
          results: [],
        };
      },
    });

    assert.equal(receivedInputDesc, "RAW_FETCHER_TEXT_FOR_GEMINI");
  });

  it("T-B5.1: degrade guard protects new sources (himalayas, jobicy, remoteok, gdg) against sync_checkpoints.last_good_count while plausible counts prune normally", async () => {
    const existingRows = [
      {
        id: "him-old",
        source: "himalayas",
        external_id: "him-old",
        title: "Senior Software Engineer",
        description: "{}",
        source_hash: "h1",
        updated_at: "2026-11-20T00:00:00Z",
        last_seen_at: "2026-11-20T00:00:00Z",
        enrichment_source: "gemini",
        dedupe_keys: [],
      },
      {
        id: "job-old",
        source: "jobicy",
        external_id: "job-old",
        title: "Staff Backend Engineer",
        description: "{}",
        source_hash: "j1",
        updated_at: "2026-11-20T00:00:00Z",
        last_seen_at: "2026-11-20T00:00:00Z",
        enrichment_source: "gemini",
        dedupe_keys: [],
      },
      {
        id: "rok-old",
        source: "remoteok",
        external_id: "rok-old",
        title: "Platform Engineer",
        description: "{}",
        source_hash: "r1",
        updated_at: "2026-11-20T00:00:00Z",
        last_seen_at: "2026-11-20T00:00:00Z",
        enrichment_source: "gemini",
        dedupe_keys: [],
      },
      {
        id: "gdg-old",
        source: "gdg",
        external_id: "gdg-old",
        title: "DevFest Old",
        description: "{}",
        source_hash: "g1",
        updated_at: "2026-11-20T00:00:00Z",
        last_seen_at: "2026-11-20T00:00:00Z",
        enrichment_source: "gemini",
        dedupe_keys: [],
      },
    ];

    const checkpoints = [
      { source_id: "himalayas", phase: "fetch", cursor: null, last_success_at: "2026-11-26T00:00:00Z", last_good_count: 50 },
      { source_id: "jobicy", phase: "fetch", cursor: null, last_success_at: "2026-11-26T00:00:00Z", last_good_count: 50 },
      { source_id: "remoteok", phase: "fetch", cursor: null, last_success_at: "2026-11-26T00:00:00Z", last_good_count: 50 },
      { source_id: "gdg", phase: "fetch", cursor: null, last_success_at: "2026-11-26T00:00:00Z", last_good_count: 10 },
    ];

    const deletedIds: string[] = [];
    const makeBuilder = (table: string) => {
      const b: Record<string, unknown> = {
        then: (resolve: (v: unknown) => void) =>
          resolve({
            data: table === "sync_checkpoints" ? checkpoints : table === "seen_urls" ? [] : existingRows,
            error: null,
          }),
        select: () => b,
        in: (...a: unknown[]) => {
          void a;
          return b;
        },
        overlaps: () => Promise.resolve({ data: [], error: null }),
        eq: () => b,
        not: () => b,
        lt: () => Promise.resolve({ data: [], error: null }),
        order: () => b,
        limit: () => Promise.resolve({ data: [], error: null }),
        range: () => Promise.resolve({ data: existingRows, error: null }),
        insert: () => ({
          select: () => ({ single: () => Promise.resolve({ data: { id: "run-b5" }, error: null }) }),
          then: (resolve: (v: unknown) => void) => resolve({ error: null }),
        }),
        upsert: () => Promise.resolve({ error: null }),
        update: () => ({ in: () => Promise.resolve({ error: null }), eq: () => Promise.resolve({ error: null }) }),
        delete: () => {
          const del: Record<string, unknown> = {
            then: (resolve: (v: unknown) => void) => resolve({ error: null }),
            in: (...a: unknown[]) => {
              if (table === "opportunities" && a[0] === "id" && Array.isArray(a[1])) {
                deletedIds.push(...(a[1] as string[]));
              }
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

    // himalayas returns 4 (<20% of 50 -> degraded), jobicy returns 0 (degraded), remoteok returns 0 (degraded), gdg returns 5 (>=20% of 10 -> plausible, prunes gdg-old)
    const gdgNewItem: OpportunityInput = {
      source: "gdg",
      external_id: "gdg-new",
      category: "events",
      title: "DevFest Islamabad 2026",
      organization: "GDG Islamabad",
      description: "Google developer conference in Islamabad",
      url: "https://gdg.community.dev/events/details/gdg-isb-2026/",
      logo_url: null,
      location: "Islamabad, Pakistan",
      is_remote: false,
      is_free: true,
      cost_kind: "free_programme",
      open_to_pakistan: "yes",
      reward: "Free",
      tags: ["pakistan"],
      starts_at: "2026-12-10T09:00:00Z",
      ends_at: "2026-12-10T17:00:00Z",
      deadline: "2026-12-10T09:00:00Z",
      posted_at: null,
    };

    const res = await syncFetchPhase({ from: (t: string) => makeBuilder(t) } as never, {
      tier: "all",
      pruneMode: "immediate",
      fetchOverride: async () => ({
        items: [gdgNewItem],
        results: [
          { source: "himalayas", ok: true, count: 4 },
          { source: "jobicy", ok: true, count: 0 },
          { source: "remoteok", ok: true, count: 0 },
          { source: "gdg", ok: true, count: 5 },
        ],
      }),
    });

    assert.equal(res.results.find((r) => r.source === "himalayas")?.degraded, true);
    assert.equal(res.results.find((r) => r.source === "jobicy")?.degraded, true);
    assert.equal(res.results.find((r) => r.source === "remoteok")?.degraded, true);
    assert.equal(res.results.find((r) => r.source === "gdg")?.degraded, false);

    assert.equal(deletedIds.includes("him-old"), false, "degraded himalayas must not prune");
    assert.equal(deletedIds.includes("job-old"), false, "degraded jobicy must not prune");
    assert.equal(deletedIds.includes("rok-old"), false, "degraded remoteok must not prune");
    assert.equal(deletedIds.includes("gdg-old"), true, "plausible gdg fetch should prune missing stale rows");
  });

  it("T-B5.2: SOURCES, TIERS, SOURCE_CATEGORIES, and sourceLabel register all new sources cleanly", async () => {
    const { SOURCES, TIERS } = await import("../src/lib/sources");
    const { SOURCE_CATEGORIES, verifiedCategory } = await import("../src/lib/source-categories");
    const { sourceLabel, displayCategory } = await import("../src/lib/opportunity-facts");

    const fastSet = new Set<string>(TIERS.fast);
    const slowSet = new Set<string>(TIERS.slow);

    for (const id of Object.keys(SOURCES)) {
      assert.ok(id in SOURCE_CATEGORIES, `${id} must exist in SOURCE_CATEGORIES`);
      assert.ok(fastSet.has(id) || slowSet.has(id), `${id} must be assigned to fast or slow tier`);
      assert.notEqual(sourceLabel(id), id, `${id} must have a human-readable sourceLabel`);
    }

    for (const jobSrc of ["himalayas", "jobicy", "remoteok"]) {
      assert.equal(verifiedCategory(jobSrc, "jobs"), "jobs");
      assert.equal(verifiedCategory(jobSrc, "internships"), "internships");
      assert.equal(verifiedCategory(jobSrc, "research"), "jobs");
      assert.equal(displayCategory({ source: jobSrc, category: "research" }), "jobs");
    }
  });
});
