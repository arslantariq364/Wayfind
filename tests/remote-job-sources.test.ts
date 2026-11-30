import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { OpportunityInput } from "../src/lib/types";
import { dedupeCrossSource } from "../src/lib/opportunity-trust";
import { opportunityChips } from "../src/lib/opportunity-facts";

describe("B3.1: Himalayas, Jobicy, and Remote OK contract tests", () => {
  it("T-B3.1a & T-B3.1b: Himalayas maps tech roles, skips non-tech/expired, sets free_to_apply, and derives open_to_pakistan from locationRestrictions", async () => {
    const mod = (await import("../src/lib/sources/himalayas")) as {
      fetchHimalayasWithCheckpoint: (opts?: {
        fetchJSON?: (url: string) => Promise<unknown>;
        maxPages?: number;
        cursor?: string | null;
        now?: Date;
      }) => Promise<{
        items: Array<{
          source: string;
          external_id: string;
          category: string;
          title: string;
          url: string;
          cost_kind?: string;
          open_to_pakistan?: string;
          reward: string | null;
        }>;
        nextCursor: string | null;
        partial?: boolean;
      }>;
    };

    const now = new Date("2026-11-27T12:00:00Z");
    const mockFetch = async (url: string) => {
      if (!url.includes("cursor=")) {
        return {
          nextCursor: "cur-2",
          jobs: [
            {
              guid: "him-1",
              title: "Senior TypeScript Engineer",
              excerpt: "Build distributed APIs",
              companyName: "CloudScale",
              companyLogo: "https://cdn.example.com/logo.png",
              employmentType: "Full Time",
              minSalary: 90000,
              maxSalary: 120000,
              currency: "USD",
              salaryPeriod: "YEAR",
              locationRestrictions: [],
              categories: ["Engineering"],
              description: "<p>Node and Postgres</p>",
              pubDate: 1764000000,
              expiryDate: Math.floor(now.getTime() / 1000) + 86400 * 10,
              applicationLink: "https://himalayas.app/companies/cloudscale/jobs/senior-ts",
            },
            {
              guid: "him-2",
              title: "Staff Backend Engineer",
              companyName: "USOnlyCo",
              locationRestrictions: ["US"],
              description: "<p>Go services</p>",
              pubDate: 1764000000,
              expiryDate: Math.floor(now.getTime() / 1000) + 86400 * 10,
              applicationLink: "https://himalayas.app/companies/usonly/jobs/staff-go",
            },
            {
              guid: "him-3",
              title: "Enterprise Account Executive",
              companyName: "SalesCo",
              locationRestrictions: [],
              description: "<p>Quota carrying sales</p>",
              pubDate: 1764000000,
              applicationLink: "https://himalayas.app/companies/salesco/jobs/ae",
            },
            {
              guid: "him-4",
              title: "Expired Python Developer",
              companyName: "OldCo",
              locationRestrictions: ["PK"],
              description: "<p>Python</p>",
              pubDate: 1764000000,
              expiryDate: Math.floor(now.getTime() / 1000) - 3600,
              applicationLink: "https://himalayas.app/companies/oldco/jobs/expired",
            },
          ],
        };
      }
      return { nextCursor: null, jobs: [] };
    };

    const res = await mod.fetchHimalayasWithCheckpoint({ fetchJSON: mockFetch, maxPages: 2, now });
    assert.equal(res.items.length, 2, "must drop non-tech AE and expired Python role");
    assert.equal(res.items[0]?.cost_kind, "free_to_apply");
    assert.equal(res.items[0]?.open_to_pakistan, "yes");
    assert.equal(res.items[0]?.url, "https://himalayas.app/companies/cloudscale/jobs/senior-ts");
    assert.ok(res.items[0]?.reward?.includes("90,000") || res.items[0]?.reward?.includes("USD"));
    assert.equal(res.items[1]?.open_to_pakistan, "no");
    assert.equal(res.nextCursor, null);
  });

  it("T-B3.1a & T-B3.1b: Jobicy maps tech roles, handles jobGeo eligibility, and sets free_to_apply", async () => {
    const mod = (await import("../src/lib/sources/jobicy")) as {
      fetchJobicyWithCheckpoint: (opts?: {
        fetchJSON?: (url: string) => Promise<unknown>;
        maxPages?: number;
      }) => Promise<{
        items: Array<{
          source: string;
          external_id: string;
          category: string;
          title: string;
          url: string;
          cost_kind?: string;
          open_to_pakistan?: string;
        }>;
      }>;
    };

    const mockFetch = async () => ({
      hasMore: false,
      nextCursor: null,
      jobs: [
        {
          id: 901,
          url: "https://jobicy.com/jobs/901-ml-engineer",
          jobTitle: "Machine Learning Engineer",
          companyName: "DeepTech",
          jobIndustry: ["Engineering"],
          jobType: ["Full-time"],
          jobGeo: "Anywhere",
          jobDescription: "<p>PyTorch and LLMs</p>",
          pubDate: "2026-11-26 10:00:00",
        },
        {
          id: 902,
          url: "https://jobicy.com/jobs/902-devops",
          jobTitle: "DevOps Engineer",
          companyName: "InfraUS",
          jobType: ["Full-time"],
          jobGeo: "USA",
          jobDescription: "<p>Kubernetes</p>",
          pubDate: "2026-11-26 10:00:00",
        },
        {
          id: 903,
          url: "https://jobicy.com/jobs/903-nurse",
          jobTitle: "Registered Nurse",
          companyName: "CareCo",
          jobType: ["Full-time"],
          jobGeo: "Anywhere",
          jobDescription: "<p>Healthcare</p>",
          pubDate: "2026-11-26 10:00:00",
        },
      ],
    });

    const res = await mod.fetchJobicyWithCheckpoint({ fetchJSON: mockFetch, maxPages: 1 });
    assert.equal(res.items.length, 2);
    assert.equal(res.items[0]?.cost_kind, "free_to_apply");
    assert.equal(res.items[0]?.open_to_pakistan, "yes");
    assert.equal(res.items[1]?.open_to_pakistan, "no");
  });

  it("T-B3.1a, T-B3.1b & T-B3.1c: Remote OK skips header item, preserves Remote OK URL, stays honest on ambiguous Remote, and dedupes across sources", async () => {
    const mod = (await import("../src/lib/sources/remoteok")) as {
      fetchRemoteOk: (opts?: { fetchJSON?: (url: string) => Promise<unknown> }) => Promise<OpportunityInput[]>;
    };

    const payload = [
      { last_updated: 1795773631, legal: "API Terms of Service" },
      {
        id: "101",
        epoch: 1764000000,
        company: "Acme",
        position: "Software Engineer Intern",
        tags: ["react", "typescript"],
        description: "<p>Frontend internship</p>",
        location: "",
        url: "https://remoteok.com/remote-jobs/101-software-engineer-intern-acme",
        apply_url: "https://acme.example/apply",
        salary_min: 20000,
        salary_max: 30000,
      },
      {
        id: "102",
        epoch: 1764000000,
        company: "StatesOnly",
        position: "Full Stack Developer",
        tags: ["node"],
        description: "<p>Node API</p>",
        location: "US Only",
        url: "https://remoteok.com/remote-jobs/102-fullstack",
      },
      {
        id: "103",
        epoch: 1764000000,
        company: "SalesOrg",
        position: "Customer Success Manager",
        tags: ["support"],
        description: "<p>Support</p>",
        location: "Worldwide",
        url: "https://remoteok.com/remote-jobs/103-csm",
      },
    ];

    const items = await mod.fetchRemoteOk({ fetchJSON: async () => payload });
    assert.equal(items.length, 2);
    assert.equal(items[0]?.category, "internships");
    assert.equal(items[0]?.cost_kind, "free_to_apply");
    assert.equal(items[0]?.open_to_pakistan, "unknown", "ambiguous empty/Remote location must stay unknown");
    assert.equal(items[0]?.url, "https://remoteok.com/remote-jobs/101-software-engineer-intern-acme");
    assert.equal(items[1]?.open_to_pakistan, "no");

    const chips = opportunityChips({
      category: "jobs",
      source: "remoteok",
      starts_at: null,
      ends_at: null,
      deadline: null,
      reward: null,
      is_free: true,
      cost_kind: "free_to_apply",
      posted_at: null,
    });
    assert.equal(chips.some((c) => c.kind === "cost" && c.text === "Free"), false);

    // Cross-source dedup collapses matching canonical URL
    const dup = { ...items[0]!, source: "arbeitnow", external_id: "arb-101" };
    const collapsed = dedupeCrossSource([items[0]!, dup]);
    assert.equal(collapsed.length, 1);
    assert.equal(collapsed[0]?.raw_sources?.length, 2);
  });
});
