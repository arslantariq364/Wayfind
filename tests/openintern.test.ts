import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  fetchOpenInternWithCheckpoint,
  parseOpenInternCursor,
} from "../src/lib/sources/openintern";

describe("OpenIntern: remote tech internships source", () => {
  it("parseOpenInternCursor extracts page number safely", () => {
    assert.equal(parseOpenInternCursor("page:5"), 5);
    assert.equal(parseOpenInternCursor("page:1"), 1);
    assert.equal(parseOpenInternCursor(null), 1);
    assert.equal(parseOpenInternCursor("invalid"), 1);
  });

  it("fetchOpenInternWithCheckpoint maps fields to OpportunityInput schema correctly", async () => {
    const mockData = {
      page: 1,
      limit: 100,
      total: 2,
      total_pages: 1,
      has_more: false,
      jobs: [
        {
          role_family_id: "benchling-summer-2027",
          company: {
            name: "Benchling",
            slug: "benchling",
            ats: "ashby",
          },
          title: "Software Engineer, Intern (Summer 2027)",
          postings: [
            {
              id: "benchling-post-1",
              title: "Software Engineer, Intern (Summer 2027)",
              location: "San Francisco, CA · Remote",
              posted_at: "2026-11-23T14:31:51.957Z",
              apply_url: "https://jobs.ashbyhq.com/benchling/96370",
            },
          ],
        },
        {
          role_family_id: "mistral-ai-intern-2027",
          company: {
            name: "Mistral AI",
            slug: "mistral-ai",
            ats: "ashby",
          },
          title: "AI Scientist - (Internship, Masters or Phd)",
          postings: [
            {
              id: "mistral-post-1",
              title: "AI Scientist - (Internship, Masters or Phd)",
              location: "Paris · Remote",
              posted_at: "2026-11-06T17:49:16.367Z",
              apply_url: "https://jobs.ashbyhq.com/mistral.ai/f724",
            },
          ],
        },
        {
          role_family_id: "corp-hr-intern",
          company: {
            name: "GenericCorp",
            slug: "genericcorp",
            ats: "workday",
          },
          title: "Human Resources and Recruiting Intern",
          postings: [
            {
              id: "hr-post-1",
              title: "Human Resources and Recruiting Intern",
              location: "Remote",
              posted_at: "2026-11-10T00:00:00Z",
              apply_url: "https://corp.workday.com/hr-intern",
            },
          ],
        },
      ],
    };

    const mockFetch = async () => mockData;

    const res = await fetchOpenInternWithCheckpoint({
      fetchJSON: mockFetch,
      maxPages: 1,
      paceMs: 0,
    });

    // HR intern must be filtered out, leaving 2 tech internships
    assert.equal(res.items.length, 2);

    const benchling = res.items.find((i) => i.external_id === "benchling-post-1")!;
    assert.equal(benchling.source, "openintern");
    assert.equal(benchling.category, "internships");
    assert.equal(benchling.title, "Software Engineer, Intern (Summer 2027)");
    assert.equal(benchling.organization, "Benchling");
    assert.equal(benchling.is_remote, true);
    assert.equal(benchling.is_free, true);
    assert.equal(benchling.cost_kind, "free_to_apply");
    assert.equal(benchling.url, "https://jobs.ashbyhq.com/benchling/96370");
    assert.equal(benchling.posted_at, "2026-11-23T14:31:51.957Z");
    assert.equal(benchling.details?.employment, "Internship");
    assert.equal(benchling.details?.seniority, "Entry level");
    assert.ok(Array.isArray(benchling.tags));

    const mistral = res.items.find((i) => i.external_id === "mistral-post-1")!;
    assert.equal(mistral.source, "openintern");
    assert.equal(mistral.category, "internships");
    assert.equal(mistral.title, "AI Scientist - (Internship, Masters or Phd)");
    assert.equal(mistral.organization, "Mistral AI");
    assert.equal(mistral.is_remote, true);
    assert.equal(mistral.url, "https://jobs.ashbyhq.com/mistral.ai/f724");
    assert.ok(mistral.tags.includes("ai"));
  });
});
