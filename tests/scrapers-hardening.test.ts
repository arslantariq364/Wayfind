import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { asArray, pastBudget, safeDate, safeHttpUrl, safeIso, type FetchJson } from "../src/lib/sources/util";
import { parsePeriod } from "../src/lib/sources/devpost";
import { fetchArbeitnow } from "../src/lib/sources/arbeitnow";
import { fetchDevpost } from "../src/lib/sources/devpost";
import { fetchRemotive } from "../src/lib/sources/remotive";
import { fetchUnstop } from "../src/lib/sources/unstop";
import { fetchKaggle } from "../src/lib/sources/contests";

describe("source input hardening helpers", () => {
  it("safeIso parses valid dates and returns null for invalid ones", () => {
    assert.equal(safeIso("2026-11-20T10:00:00Z"), "2026-11-20T10:00:00.000Z");
    assert.equal(safeIso("2026-11-20"), "2026-11-20T00:00:00.000Z");
    assert.equal(safeIso(1763000000000), "2025-11-13T02:13:20.000Z");
    assert.equal(safeIso("not-a-date"), null);
    assert.equal(safeIso(null), null);
  });

  it("safeHttpUrl only accepts absolute http(s) URLs", () => {
    assert.equal(safeHttpUrl("https://example.com/x"), "https://example.com/x");
    assert.equal(safeHttpUrl("javascript:alert(1)"), null);
    assert.equal(safeHttpUrl("   "), null);
  });

  it("asArray coerces malformed payloads to empty arrays and safeDate reads epoch millis", () => {
    assert.deepEqual(asArray({ jobs: [] }), []);
    assert.equal(asArray(null).length, 0);
    assert.equal(asArray([{ id: 1 }]).length, 1);
    assert.equal(safeDate(1763000000000)?.toISOString(), "2025-11-13T02:13:20.000Z");
    assert.equal(safeDate("garbage"), null);
  });

  it("pastBudget reports when the source budget elapsed", () => {
    assert.equal(pastBudget(Date.now() - 5_000, 1_000), true);
    assert.equal(pastBudget(Date.now(), 1_000), false);
  });
});

describe("devpost fetch hardening", () => {
  it("parsePeriod accepts the en dash and keeps global results when a PK search fails", async () => {
    const [s, e] = parsePeriod("Oct 30 – Dec 04, 2026");
    assert.equal(s?.toISOString(), "2026-10-30T00:00:00.000Z");
    assert.equal(e?.toISOString(), "2026-12-04T23:59:00.000Z");

    const fetchJSON: FetchJson = async (url: string) => {
      if (url.includes("challenge_type")) throw new Error("pk search unavailable");
      return {
        hackathons: [
          {
            id: 5,
            title: "Global AI Hack",
            displayed_location: { icon: "globe", location: "Online" },
            open_state: "open",
            thumbnail_url: null,
            url: "https://devpost.com/hackathons/global-ai-hack",
            submission_period_dates: "Nov 01 - Nov 08, 2026",
            themes: [{ id: 1, name: "AI" }],
            prize_amount: "$1000",
            prizes_counts: { cash: 1000, other: 0 },
            registrations_count: 10,
            organization_name: "Acme",
            invite_only: false,
            eligibility_requirement_invite_only_description: null,
            managed_by_devpost_badge: true,
          },
        ],
        meta: { total_count: 1, per_page: 25 },
      };
    };

    const items = await fetchDevpost(1, { fetchJSON });
    assert.equal(items.length, 1);
    assert.equal(items[0]!.external_id, "5");
  });
});

describe("remotive fetch hardening", () => {
  it("remotive returns the valid jobs and does not throw on an invalid publication_date", async () => {
    const jobs: unknown[] = [
      {
        id: 7,
        url: "https://remotive.com/remote/j/7",
        title: "Machine Learning Engineer",
        company_name: "Acme",
        description: "<p>Ship AI models.</p>",
        category: "Engineering",
        tags: ["machine learning"],
        job_type: "full-time",
        publication_date: "not-a-date",
        candidate_required_location: "Worldwide",
        salary: null,
      },
      {
        id: 8,
        url: "https://remotive.com/remote/j/8",
        title: "Backend Developer",
        company_name: "Beta",
        description: "<p>Ship APIs.</p>",
        category: "Web Development",
        tags: ["backend"],
        job_type: "full-time",
        publication_date: "2026-11-20",
        candidate_required_location: "Worldwide",
        salary: null,
      },
    ];

    const items = await fetchRemotive({ fetchJSON: async () => ({ jobs }) });
    assert.equal(items.length, 2);
    assert.equal(items[0]!.external_id, "7");
    assert.equal(items[0]!.posted_at, null);
    assert.equal(items[1]!.external_id, "8");
    assert.equal(items[1]!.posted_at, "2026-11-20T00:00:00.000Z");
  });
});

describe("arbeitnow fetch hardening", () => {
  const job = (slug: string) => ({
    slug,
    company_name: "Acme",
    title: "Machine Learning Engineer",
    description: "<p>Ship models.</p>",
    remote: true,
    url: `https://www.arbeitnow.com/jobs/${slug}`,
    tags: ["machine learning"],
    job_types: ["full-time"],
    location: "Remote",
    created_at: 1763000000,
  });

  it("arbeitnow keeps page 1 results when page 2 fails and stops before later pages", async () => {
    const calls: string[] = [];
    const fetchJSON: FetchJson = async (url: string) => {
      calls.push(url);
      if (url.includes("page=2")) throw new Error("page 2 unavailable");
      return { data: [job("ml-engineer")] };
    };
    const items = await fetchArbeitnow(4, { fetchJSON });
    assert.equal(items.length, 1);
    assert.equal(items[0]!.external_id, "ml-engineer");
    assert.ok(calls.every((u) => !u.includes("page=3")));
  });

  it("arbeitnow stops before a later page when the source budget is exhausted", async () => {
    const calls: string[] = [];
    const fetchJSON: FetchJson = async (url: string) => {
      calls.push(url);
      await new Promise((r) => setTimeout(r, 5));
      if (url.includes("page=2")) throw new Error("should not be fetched");
      return { data: [job("ml-engineer")] };
    };
    const items = await fetchArbeitnow(4, { fetchJSON, budgetMs: 1 });
    assert.equal(items.length, 1);
    assert.equal(calls.filter((u) => u.includes("page=2")).length, 0);
  });

  it("arbeitnow still throws on a first-page failure", async () => {
    const fetchJSON: FetchJson = async () => {
      throw new Error("network down");
    };
    await assert.rejects(() => fetchArbeitnow(4, { fetchJSON }), /network down/);
  });

  it("arbeitnow skips job records without a title or usable URL", async () => {
    const fetchJSON: FetchJson = async () => ({
      data: [
        {
          ...job("no-url"),
          url: "javascript:alert(1)",
        },
        {
          ...job("ok"),
          slug: "ok",
          url: "https://www.arbeitnow.com/jobs/ok",
        },
      ],
    });
    const items = await fetchArbeitnow(4, { fetchJSON });
    assert.equal(items.length, 1);
    assert.equal(items[0]!.external_id, "ok");
  });
});

describe("unstop fetch hardening", () => {
  const item = (id: number, deadline: string | null) => ({
    id,
    title: "AI Hackathon",
    seo_url: `https://unstop.com/ai-hackathon-${id}`,
    type: "hackathon",
    subtype: "hackathon",
    region: "online",
    end_date: deadline,
    details: "<p>Who can join: students worldwide.</p>",
    isPaid: false,
    organisation: { name: "Acme" },
    filters: [],
    required_skills: [{ skill: "machine learning" }],
    prizes: [],
    regnRequirements: { end_regn_dt: deadline, eligibility: "{}" },
    address_with_country_logo: null,
  });

  it("unstop returns page 1 results when a later page fails and skips invalid deadlines", async () => {
    const fetchJSON: FetchJson = async (url: string) => {
      if (url.includes("page=2")) throw new Error("page 2 unavailable");
      if (url.includes("opportunity=hackathons")) {
        return { data: { data: [item(1, "2027-06-01T00:00:00Z"), item(2, "not-a-date")], total: 2, last_page: 2 } };
      }
      return { data: { data: [], total: 0, last_page: 1 } };
    };
    const items = await fetchUnstop({ fetchJSON });
    assert.equal(items.length, 1);
    assert.equal(items[0]!.external_id, "1");
    assert.equal(items[0]!.deadline, "2027-06-01T00:00:00.000Z");
  });
});

describe("kaggle fetch hardening", () => {
  it("kaggle keeps page 1 competitions when page 2 fails", async () => {
    const prevToken = process.env.KAGGLE_API_TOKEN;
    process.env.KAGGLE_API_TOKEN = "dummy-token";
    try {
      const fetchJSON: FetchJson = async (url: string) => {
        if (url.includes("page=2")) throw new Error("page 2 unavailable");
        return [
          {
            id: 99,
            ref: "https://www.kaggle.com/competitions/99",
            title: "AI Challenge",
            url: "https://www.kaggle.com/competitions/99",
            deadline: "2027-01-01T00:00:00Z",
            category: "Featured",
            reward: "10000",
            organizationName: "Kaggle",
            tags: [],
            description: "Build models.",
            evaluationMetric: "Accuracy",
            maxTeamSize: 3,
            teamCount: 12,
          },
        ];
      };
      const items = await fetchKaggle({ fetchJSON });
      assert.equal(items.length, 1);
      assert.equal(items[0]!.external_id, "99");
    } finally {
      if (prevToken === undefined) delete process.env.KAGGLE_API_TOKEN;
      else process.env.KAGGLE_API_TOKEN = prevToken;
    }
  });
});
