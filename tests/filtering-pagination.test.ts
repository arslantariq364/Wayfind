import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { listCategory, PAGE_SIZE } from "../src/lib/queries";
import type { Opportunity, Profile } from "../src/lib/types";

function makeProfile(overrides: Partial<Profile> = {}): Profile {
  return {
    id: "user-pk",
    email: "applicant@example.pk",
    full_name: "Hamza",
    avatar_url: null,
    avatar_preset: null,
    user_type: "student",
    headline: "Undergraduate Computer Science",
    current_level: "undergraduate",
    education: "BS Computer Science",
    goals: "Software engineering role",
    location: "Lahore",
    country: "Pakistan",
    open_to_remote: true,
    skills: ["python", "typescript", "react"],
    interests: ["web", "ai"],
    preferred_categories: ["internships", "jobs"],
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

describe("Filtering and Pagination: eligibility before pagination & consistent page fills", () => {
  it("filters ineligible items before pagination, correctly filling page 1 with 24 items", async () => {
    // Generate 60 raw DB records:
    // Items with odd index are explicitly closed to Pakistan (open_to_pakistan = 'no' -> ineligible)
    // Items with even index are open to Pakistan (open_to_pakistan = 'yes' -> eligible)
    const rawRecords: Opportunity[] = Array.from({ length: 60 }, (_, i) => ({
      id: `opp-${i}`,
      source: "remoshift",
      external_id: `ext-${i}`,
      category: "internships",
      title: `Internship ${i}`,
      organization: "Tech Corp",
      description: "Full stack engineering internship",
      url: `https://example.com/apply/${i}`,
      logo_url: null,
      location: i % 2 === 0 ? "Pakistan / Remote" : "USA Only (On-site)",
      is_remote: i % 2 === 0,
      is_free: true,
      cost_kind: "free_to_apply",
      deadline_state: "dated",
      open_to_pakistan: i % 2 === 0 ? "yes" : "no",
      reward: "$1000/mo",
      tags: ["typescript", "python"],
      starts_at: null,
      ends_at: null,
      deadline: `2027-0${((i % 9) + 1).toString().padStart(2, "0")}-15T00:00:00Z`,
      posted_at: "2026-11-20T00:00:00Z",
      created_at: `2026-11-20T00:${i.toString().padStart(2, "0")}:00Z`,
    }));

    const mockSupabase = {
      from: () => ({
        select: () => ({
          eq: () => ({
            or: () => ({
              or: () => ({
                order: () => ({
                  order: () => ({
                    range: (from: number, to: number) =>
                      Promise.resolve({
                        data: rawRecords.slice(from, to + 1),
                        error: null,
                      }),
                  }),
                }),
              }),
            }),
          }),
        }),
      }),
    };

    // Exactly 30 records are eligible (even indices).
    // Page 1 must return exactly PAGE_SIZE (24) items, NOT 12 underfilled items!
    const page1 = await listCategory(mockSupabase as never, makeProfile(), "internships", {
      page: 1,
      sort: "deadline",
    });

    assert.equal(page1.total, 30, "Total must match filtered eligible records count (30), not raw 60");
    assert.equal(page1.pages, 2, "30 items at 24/page must yield 2 pages");
    assert.equal(page1.page, 1);
    assert.equal(page1.items.length, PAGE_SIZE, "Page 1 must be consistently filled with 24 items");
    assert.ok(
      page1.items.every((it) => it.open_to_pakistan === "yes"),
      "All page 1 items must be eligible for the user",
    );

    // Page 2 should contain the remaining 6 eligible items
    const page2 = await listCategory(mockSupabase as never, makeProfile(), "internships", {
      page: 2,
      sort: "deadline",
    });

    assert.equal(page2.total, 30);
    assert.equal(page2.page, 2);
    assert.equal(page2.items.length, 6, "Page 2 must contain remaining 6 items");
    assert.ok(page2.items.every((it) => it.open_to_pakistan === "yes"));
  });

  it("sorting remains deterministic across pages", async () => {
    const rawRecords: Opportunity[] = [
      {
        id: "opp-late",
        source: "openintern",
        external_id: "late-1",
        category: "internships",
        title: "Late Deadline Intern",
        organization: "Corp A",
        description: "Eng role",
        url: "https://example.com/late",
        logo_url: null,
        location: "Worldwide",
        is_remote: true,
        is_free: true,
        cost_kind: "free_to_apply",
        deadline_state: "dated",
        open_to_pakistan: "yes",
        reward: null,
        tags: ["typescript"],
        starts_at: null,
        ends_at: null,
        deadline: "2027-06-01T00:00:00Z",
        posted_at: null,
        created_at: "2026-11-20T00:00:00Z",
      },
      {
        id: "opp-early",
        source: "openintern",
        external_id: "early-1",
        category: "internships",
        title: "Early Deadline Intern",
        organization: "Corp B",
        description: "Eng role",
        url: "https://example.com/early",
        logo_url: null,
        location: "Worldwide",
        is_remote: true,
        is_free: true,
        cost_kind: "free_to_apply",
        deadline_state: "dated",
        open_to_pakistan: "yes",
        reward: null,
        tags: ["typescript"],
        starts_at: null,
        ends_at: null,
        deadline: "2026-12-15T00:00:00Z",
        posted_at: null,
        created_at: "2026-11-20T00:00:00Z",
      },
    ];

    const mockSupabase = {
      from: () => ({
        select: () => ({
          eq: () => ({
            or: () => ({
              or: () => ({
                order: () => ({
                  order: () => ({
                    range: () => Promise.resolve({ data: rawRecords, error: null }),
                  }),
                }),
              }),
            }),
          }),
        }),
      }),
    };

    const res = await listCategory(mockSupabase as never, makeProfile(), "internships", {
      sort: "deadline",
    });

    assert.equal(res.items.length, 2);
    assert.equal(res.items[0]?.id, "opp-early", "Earlier deadline must sort first");
    assert.equal(res.items[1]?.id, "opp-late");
  });
});
