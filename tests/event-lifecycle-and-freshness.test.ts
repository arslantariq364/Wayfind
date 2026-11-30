import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { opportunityTiming } from "../src/lib/opportunity-facts";
import {
  isOpportunityExpired,
  isOpportunityStale,
  validateApplicationUrl,
  verifyOpportunityListing,
} from "../src/lib/opportunity-trust";

describe("Event Lifecycle & Freshness: boundary dates, missing dates & link verification", () => {
  const frozenNow = new Date("2026-11-28T12:00:00Z");

  it("event with start date in the past and no end date must NOT remain upcoming", () => {
    // Event started 3 days ago: 2026-11-25
    const timing = opportunityTiming(
      {
        category: "hackathons",
        source: "mlh",
        starts_at: "2026-11-25T00:00:00Z",
        ends_at: null,
        deadline: null,
        deadline_state: "check_source",
        reward: null,
        is_free: true,
        cost_kind: "free_programme",
        posted_at: null,
      },
      frozenNow,
    );

    assert.notEqual(timing.status, "Upcoming", "Past start date must not be 'Upcoming'");
    assert.notEqual(timing.status, "Soon", "Past start date must not be 'Soon'");
    assert.equal(timing.tone, "ended", "Past event tone must be 'ended'");
    assert.equal(timing.status, "Completed", "Past single-day event must be classified 'Completed'");
  });

  it("event starting today is classified as happening today", () => {
    const timing = opportunityTiming(
      {
        category: "hackathons",
        source: "mlh",
        starts_at: "2026-11-28T00:00:00Z",
        ends_at: null,
        deadline: null,
        deadline_state: "check_source",
        reward: null,
        is_free: true,
        cost_kind: "free_programme",
        posted_at: null,
      },
      frozenNow,
    );

    assert.equal(timing.status, "Happening today");
    assert.equal(timing.tone, "live");
  });

  it("event starting tomorrow is classified as Tomorrow", () => {
    const timing = opportunityTiming(
      {
        category: "hackathons",
        source: "mlh",
        starts_at: "2026-11-29T00:00:00Z",
        ends_at: null,
        deadline: null,
        deadline_state: "check_source",
        reward: null,
        is_free: true,
        cost_kind: "free_programme",
        posted_at: null,
      },
      frozenNow,
    );

    assert.equal(timing.status, "Tomorrow");
    assert.equal(timing.tone, "soon");
  });

  it("event starting next month is classified as Upcoming", () => {
    const timing = opportunityTiming(
      {
        category: "hackathons",
        source: "mlh",
        starts_at: "2026-12-25T00:00:00Z",
        ends_at: null,
        deadline: null,
        deadline_state: "check_source",
        reward: null,
        is_free: true,
        cost_kind: "free_programme",
        posted_at: null,
      },
      frozenNow,
    );

    assert.equal(timing.status, "Upcoming");
    assert.equal(timing.tone, "upcoming");
  });

  it("multi-day event transitions between Upcoming, Live/Ongoing, and Ended", () => {
    const item = {
      category: "competitions" as const,
      source: "atcoder",
      starts_at: "2026-11-28T10:00:00Z",
      ends_at: "2026-11-28T14:00:00Z",
      deadline: null,
      deadline_state: "dated" as const,
      reward: null,
      is_free: true,
      cost_kind: "free_programme" as const,
      posted_at: null,
    };

    // Before start
    const before = opportunityTiming(item, new Date("2026-11-28T08:00:00Z"));
    assert.ok(before.status === "Starting soon" || before.status === "Today");

    // During event (Live now)
    const during = opportunityTiming(item, new Date("2026-11-28T12:00:00Z"));
    assert.equal(during.status, "Live now");
    assert.equal(during.tone, "live");
    assert.ok(during.progress !== null && during.progress > 0);

    // After end
    const after = opportunityTiming(item, new Date("2026-11-28T15:00:00Z"));
    assert.equal(after.status, "Ended");
    assert.equal(after.tone, "ended");
  });

  it("opportunity with expired deadline is marked Closed", () => {
    const timing = opportunityTiming(
      {
        category: "scholarships",
        source: "curated",
        starts_at: null,
        ends_at: null,
        deadline: "2026-10-01T00:00:00Z",
        deadline_state: "dated",
        reward: "$5000",
        is_free: true,
        cost_kind: "free_programme",
        posted_at: null,
      },
      frozenNow,
    );

    assert.equal(timing.status, "Closed");
    assert.equal(timing.tone, "ended");
  });

  it("validateApplicationUrl rejects invalid, malformed, and private URLs safely", () => {
    // Malformed & bad protocols
    assert.equal(validateApplicationUrl("").valid, false);
    assert.equal(validateApplicationUrl("not-a-url").valid, false);
    assert.equal(validateApplicationUrl("javascript:alert(1)").valid, false);
    assert.equal(validateApplicationUrl("file:///etc/passwd").valid, false);

    // SSRF / internal hosts
    assert.equal(validateApplicationUrl("http://localhost:3000/apply").valid, false);
    assert.equal(validateApplicationUrl("http://127.0.0.1/apply").valid, false);
    assert.equal(validateApplicationUrl("http://192.168.1.1/apply").valid, false);
    assert.equal(validateApplicationUrl("http://10.0.0.1/apply").valid, false);

    // Valid external links
    const ok1 = validateApplicationUrl("https://careers.google.com/jobs/results/1234");
    assert.equal(ok1.valid, true);
    assert.ok(ok1.normalizedUrl?.startsWith("https://careers.google.com"));

    const ok2 = validateApplicationUrl("https://jobs.lever.co/company/role?utm_source=feed");
    assert.equal(ok2.valid, true);
    // Strips tracking params
    assert.ok(!ok2.normalizedUrl?.includes("utm_source"));
  });

  it("isOpportunityExpired detects expired deadlines and passed single-day events", () => {
    // Future deadline
    assert.equal(isOpportunityExpired({ deadline: "2027-01-01T00:00:00Z" }, frozenNow).expired, false);

    // Past deadline
    assert.equal(isOpportunityExpired({ deadline: "2026-11-01T00:00:00Z" }, frozenNow).expired, true);

    // Date-only deadline on the current date: stays open through end of day in PKT (+05:00)
    // frozenNow is 2026-11-28 17:00:00 PKT (12:00:00 UTC).
    // Deadline 2026-11-28 closes at 23:59:59.999 PKT, so it must still be open!
    assert.equal(isOpportunityExpired({ deadline: "2026-11-28" }, frozenNow).expired, false);
    assert.equal(isOpportunityExpired({ deadline: "2026-11-28T00:00:00Z" }, frozenNow).expired, false);

    // Date-only deadline closes once the calendar day in PKT has ended
    const dayAfterNow = new Date("2026-11-29T00:01:00+05:00");
    assert.equal(isOpportunityExpired({ deadline: "2026-11-28" }, dayAfterNow).expired, true);

    // Past ends_at
    assert.equal(isOpportunityExpired({ ends_at: "2026-11-20T00:00:00Z" }, frozenNow).expired, true);

    // Single-day event from 5 days ago with no end date
    assert.equal(isOpportunityExpired({ starts_at: "2026-11-20T00:00:00Z" }, frozenNow).expired, true);

    // Single-day event happening today is NOT expired
    assert.equal(isOpportunityExpired({ starts_at: "2026-11-28T00:00:00Z" }, frozenNow).expired, false);

    // Multi-day event active during window is NOT expired
    assert.equal(
      isOpportunityExpired({ starts_at: "2026-11-26T00:00:00Z", ends_at: "2026-11-30T00:00:00Z" }, frozenNow).expired,
      false,
    );

    // Multi-day event after ends_at is expired
    assert.equal(
      isOpportunityExpired(
        { starts_at: "2026-11-20T00:00:00Z", ends_at: "2026-11-24T00:00:00Z" },
        frozenNow,
      ).expired,
      true,
    );
  });

  it("isOpportunityStale flags unconfirmed listings older than threshold", () => {
    // Listing seen 10 days ago is fresh
    assert.equal(
      isOpportunityStale({ last_seen_at: "2026-11-18T00:00:00Z", category: "jobs" }, 45, frozenNow).stale,
      false,
    );

    // Job listing not seen for 50 days (>45 threshold) is stale
    assert.equal(
      isOpportunityStale({ last_seen_at: "2026-10-01T00:00:00Z", category: "jobs" }, 45, frozenNow).stale,
      true,
    );

    // Listing with active future deadline is protected from being marked stale
    assert.equal(
      isOpportunityStale(
        {
          last_seen_at: "2026-09-01T00:00:00Z",
          deadline: "2027-02-01T00:00:00Z",
          category: "scholarships",
        },
        60,
        frozenNow,
      ).stale,
      false,
    );
  });

  it("verifyOpportunityListing yields consolidated verification report", () => {
    const verified = verifyOpportunityListing(
      {
        url: "https://greenhouse.io/company/jobs/123",
        deadline: "2027-01-01T00:00:00Z",
        last_seen_at: "2026-11-27T00:00:00Z",
      },
      frozenNow,
    );
    assert.equal(verified.status, "verified");
    assert.equal(verified.valid, true);

    const badUrl = verifyOpportunityListing(
      {
        url: "javascript:void(0)",
      },
      frozenNow,
    );
    assert.equal(badUrl.status, "invalid_url");
    assert.equal(badUrl.valid, false);

    const expired = verifyOpportunityListing(
      {
        url: "https://greenhouse.io/company/jobs/123",
        deadline: "2026-10-01T00:00:00Z",
      },
      frozenNow,
    );
    assert.equal(expired.status, "expired");
    assert.equal(expired.valid, false);
  });
});
