import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  fetchRemoshiftWithCheckpoint,
  isTechInternship,
  parsePageCursor,
  parseRemoshiftCursor,
} from "../src/lib/sources/remoshift";

describe("RemoShift: remote tech jobs and internships source", () => {
  it("isTechInternship correctly filters tech roles and rejects non-tech roles", () => {
    // Tech & Engineering internships should be accepted
    assert.equal(isTechInternship("2027 Summer Internship Program - Data Science Intern"), true);
    assert.equal(isTechInternship("Summer Internship | Front-End Engineer"), true);
    assert.equal(isTechInternship("Summer Internship | Software Engineer Full Stack | Back-End"), true);
    assert.equal(isTechInternship("AI Engineer Intern"), true);
    assert.equal(isTechInternship("Engineering Intern"), true);
    assert.equal(isTechInternship("Tech Intern"), true);
    assert.equal(isTechInternship("Systems Engineering Intern"), true);
    assert.equal(isTechInternship("Test Engineering Intern"), true);
    assert.equal(isTechInternship("Intern – Java"), true);
    assert.equal(isTechInternship("Intern - MERN stack"), true);
    assert.equal(isTechInternship("Cloud Architect Internship"), true);
    assert.equal(isTechInternship("Cybersecurity Intern"), true);
    assert.equal(isTechInternship("Machine Learning Intern"), true);
    assert.equal(isTechInternship("InfoSec Intern"), true);
    assert.equal(isTechInternship("Cyber Defense Intern"), true);
    assert.equal(isTechInternship("Technical Solutions Intern"), true);
    assert.equal(isTechInternship("AppSec Intern"), true);
    assert.equal(isTechInternship("Natural Language Processing Intern"), true);
    assert.equal(isTechInternship("SWE Intern"), true);
    assert.equal(isTechInternship("SDE Intern"), true);
    assert.equal(isTechInternship("Intern - Cloud Operations"), true);
    assert.equal(isTechInternship("AI Associate Trainee - Fresher (WFH)"), true);
    assert.equal(isTechInternship("Replit Vibe Coding Intern"), true);

    // Non-tech roles should be strictly rejected
    assert.equal(isTechInternship("Internship: Business Development Representative"), false);
    assert.equal(isTechInternship("Marketing & Business Development Internship"), false);
    assert.equal(isTechInternship("Unpaid HR and Recruiting Internship"), false);
    assert.equal(isTechInternship("Intern - Commercial Sales"), false);
    assert.equal(isTechInternship("Growth marketer & Social Media Intern"), false);
    assert.equal(isTechInternship("Internship in Clinical Research"), false);
    assert.equal(isTechInternship("Internship"), false);
  });

  it("parseRemoshiftCursor and parsePageCursor extract phase and page safely", () => {
    assert.deepEqual(parseRemoshiftCursor("intern:5"), { phase: "intern", page: 5 });
    assert.deepEqual(parseRemoshiftCursor("jobs:3"), { phase: "jobs", page: 3 });
    assert.deepEqual(parseRemoshiftCursor("page:7"), { phase: "intern", page: 7 });
    assert.deepEqual(parseRemoshiftCursor(null), { phase: "intern", page: 1 });
    assert.deepEqual(parseRemoshiftCursor("invalid"), { phase: "intern", page: 1 });

    assert.equal(parsePageCursor("page:5"), 5);
    assert.equal(parsePageCursor("jobs:4"), 4);
    assert.equal(parsePageCursor(null), 1);
  });

  it("fetchRemoshiftWithCheckpoint categorizes internships and jobs properly", async () => {
    const mockData = {
      meta: { total: 3, page: 1, per: 25 },
      jobs: [
        {
          id: "remo-1",
          title: "Full-Stack Software Engineering Intern",
          company: "CloudScale Technologies",
          location: "Remote - Worldwide",
          salary: "$30/hr",
          source: "Ashby",
          posted_at: "2026-11-20T10:00:00Z",
          work_anywhere: true,
          apply_url: "https://jobs.ashbyhq.com/cloudscale/intern-1",
          detail_url: "https://remoshift.com/job/full-stack-intern-remo-1",
        },
        {
          id: "remo-2",
          title: "Senior Site Reliability Engineer",
          company: "DataStream Systems",
          location: "Remote",
          salary: "$140,000/yr",
          source: "Greenhouse",
          posted_at: "2026-11-21T10:00:00Z",
          work_anywhere: false,
          apply_url: "https://boards.greenhouse.io/datastream/sre-1",
          detail_url: "https://remoshift.com/job/senior-sre-remo-2",
        },
        {
          id: "remo-3",
          title: "Territory Sales Manager",
          company: "AdCorp",
          location: "Remote",
          salary: null,
          source: "Lever",
          posted_at: "2026-11-20T10:00:00Z",
          work_anywhere: false,
          apply_url: "https://jobs.lever.co/adcorp/sales-mgr",
          detail_url: "https://remoshift.com/job/sales-remo-3",
        },
      ],
    };

    const mockFetch = async () => mockData;

    // Test intern phase cursor
    const resIntern = await fetchRemoshiftWithCheckpoint({
      fetchJSON: mockFetch,
      maxPages: 1,
      cursor: "intern:1",
      paceMs: 0,
    });

    // Should include tech intern and tech job, non-tech sales rejected
    assert.equal(resIntern.items.length, 2);

    const internItem = resIntern.items.find((i) => i.external_id === "remo-1")!;
    assert.equal(internItem.category, "internships");
    assert.equal(internItem.title, "Full-Stack Software Engineering Intern");
    assert.equal(internItem.open_to_pakistan, "yes");
    assert.equal(internItem.is_remote, true);
    assert.equal(internItem.details?.employment, "Internship");
    assert.equal(internItem.details?.seniority, "Entry level");

    const jobItem = resIntern.items.find((i) => i.external_id === "remo-2")!;
    assert.equal(jobItem.category, "jobs");
    assert.equal(jobItem.title, "Senior Site Reliability Engineer");
    assert.equal(jobItem.is_remote, true);
    assert.equal(jobItem.details?.employment, "Full-time");
    assert.equal(jobItem.details?.seniority, "Senior");
  });

  it("fetchRemoshiftWithCheckpoint falls back to feed.json when search API returns 0 or fails", async () => {
    const mockFeed = {
      version: "https://jsonfeed.org/version/1.1",
      items: [
        {
          id: "https://remoshift.com/job/cloud-ai-engineer-14ff760f",
          url: "https://remoshift.com/job/cloud-ai-engineer-14ff760f",
          title: "Principal Software Engineer (Cloud and AI) (BlueFlag LLP)",
          external_url: "https://jobs.workable.com/view/123",
          _remoshift: {
            company: "BlueFlag LLP",
            location: "Remote",
            salary: "$160,000",
            source_board: "Workable",
            apply_url: "https://jobs.workable.com/view/123",
          },
        },
      ],
    };

    const mockFetch = async (url: string) => {
      if (url.includes("feed.json")) return mockFeed;
      throw new Error("HTTP 503");
    };

    const res = await fetchRemoshiftWithCheckpoint({
      fetchJSON: mockFetch,
      maxPages: 1,
      paceMs: 0,
    });

    assert.equal(res.items.length, 1);
    assert.equal(res.items[0]!.title, "Principal Software Engineer (Cloud and AI)");
    assert.equal(res.items[0]!.organization, "BlueFlag LLP");
    assert.equal(res.items[0]!.category, "jobs");
    assert.ok(res.skippedReason?.includes("api_fallback_to_feed"));
  });

  it("fetchRemoshiftWithCheckpoint prioritizes MCP strategy returning tech internships and jobs", async () => {
    const mockMcpJobs = [
      {
        id: "mcp-intern-1",
        title: "Software Engineering Intern - Frontend",
        company: "Stripe",
        location: "Remote - Worldwide",
        source: "Ashby",
        posted_at: "2026-11-25T12:00:00Z",
        work_anywhere: true,
        apply_url: "https://stripe.com/jobs/intern-1",
        detail_url: "https://remoshift.com/job/mcp-intern-1",
      },
      {
        id: "mcp-job-1",
        title: "Full Stack Engineer",
        company: "Vercel",
        location: "Remote",
        source: "Greenhouse",
        posted_at: "2026-11-26T12:00:00Z",
        work_anywhere: true,
        apply_url: "https://vercel.com/jobs/dev-1",
        detail_url: "https://remoshift.com/job/mcp-job-1",
      },
    ];

    const res = await fetchRemoshiftWithCheckpoint({
      fetchMcp: async () => mockMcpJobs,
      paceMs: 0,
    });

    assert.equal(res.items.length, 2);
    const internItem = res.items.find((i) => i.external_id === "mcp-intern-1")!;
    assert.equal(internItem.category, "internships");
    assert.equal(internItem.title, "Software Engineering Intern - Frontend");
    assert.equal(internItem.organization, "Stripe");
    assert.equal(internItem.is_remote, true);

    const jobItem = res.items.find((i) => i.external_id === "mcp-job-1")!;
    assert.equal(jobItem.category, "jobs");
    assert.equal(jobItem.title, "Full Stack Engineer");
    assert.equal(jobItem.organization, "Vercel");
  });
});
