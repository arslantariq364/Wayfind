import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  checkApplicationLinkHttp,
  getDbDeadlineCutoff,
  isOpportunityExpired,
  isPrivateIp,
  isSafePublicHost,
  resolveAndValidateHost,
  validateApplicationUrl,
  verifyOpportunityListingHttp,
} from "../src/lib/opportunity-trust";
import { getTopMatches } from "../src/lib/queries";
import { deleteUserAccount } from "../src/lib/account-deletion";
import { syncFetchPhase } from "../src/lib/sync";
import type { OpportunityInput } from "../src/lib/types";

describe("HTTP Application Link Checks & SSRF Protection", () => {
  it("isSafePublicHost correctly identifies safe and unsafe hosts", () => {
    // Restricted / internal hosts
    assert.equal(isSafePublicHost("localhost"), false);
    assert.equal(isSafePublicHost("api.localhost"), false);
    assert.equal(isSafePublicHost("dev.local"), false);
    assert.equal(isSafePublicHost("internal.company.internal"), false);
    assert.equal(isSafePublicHost("router.lan"), false);
    assert.equal(isSafePublicHost("service.corp"), false);
    assert.equal(isSafePublicHost("127.0.0.1"), false);
    assert.equal(isSafePublicHost("10.0.1.20"), false);
    assert.equal(isSafePublicHost("172.16.0.1"), false);
    assert.equal(isSafePublicHost("172.31.255.255"), false);
    assert.equal(isSafePublicHost("192.168.1.1"), false);
    assert.equal(isSafePublicHost("169.254.169.254"), false); // AWS/GCP/Azure instance metadata
    assert.equal(isSafePublicHost("::1"), false);
    assert.equal(isSafePublicHost("0.0.0.0"), false);

    // Legitimate public hosts
    assert.equal(isSafePublicHost("google.com"), true);
    assert.equal(isSafePublicHost("careers.microsoft.com"), true);
    assert.equal(isSafePublicHost("boards.greenhouse.io"), true);
    assert.equal(isSafePublicHost("jobs.lever.co"), true);
    assert.equal(isSafePublicHost("devpost.com"), true);
  });

  it("validateApplicationUrl rejects malformed URLs and internal SSRF targets", () => {
    assert.equal(validateApplicationUrl("").valid, false);
    assert.equal(validateApplicationUrl("not-a-url").valid, false);
    assert.equal(validateApplicationUrl("javascript:alert(1)").valid, false);
    assert.equal(validateApplicationUrl("ftp://files.example.com").valid, false);
    assert.equal(validateApplicationUrl("http://127.0.0.1/admin").valid, false);
    assert.equal(validateApplicationUrl("http://169.254.169.254/computeMetadata/v1/").valid, false);
    assert.equal(validateApplicationUrl("https://localhost:8000").valid, false);
    assert.equal(validateApplicationUrl("http://secret.internal/api").valid, false);

    const valid = validateApplicationUrl("https://jobs.example.com/apply?id=123&utm_source=test");
    assert.equal(valid.valid, true);
    assert.equal(valid.normalizedUrl, "https://jobs.example.com/apply?id=123");
  });

  it("checkApplicationLinkHttp verifies reachable link via HEAD request", async () => {
    const mockFetch: typeof fetch = async (input, init) => {
      assert.equal(init?.method, "HEAD");
      return new Response(null, { status: 200, statusText: "OK" });
    };

    const result = await checkApplicationLinkHttp("https://careers.example.com/jobs/42", {
      fetchFn: mockFetch,
    });
    assert.equal(result.reachable, true);
    assert.equal(result.status, 200);
    assert.equal(result.redirectsFollowed, 0);
  });

  it("checkApplicationLinkHttp falls back from HEAD to GET when server disallows HEAD", async () => {
    let callCount = 0;
    const mockFetch: typeof fetch = async (input, init) => {
      callCount++;
      if (init?.method === "HEAD") {
        return new Response(null, { status: 405, statusText: "Method Not Allowed" });
      }
      return new Response("<html>Job Posting</html>", { status: 200, statusText: "OK" });
    };

    const result = await checkApplicationLinkHttp("https://boards.greenhouse.io/corp/jobs/1", {
      fetchFn: mockFetch,
    });
    assert.equal(result.reachable, true);
    assert.equal(result.status, 200);
    assert.equal(callCount, 2);
  });

  it("checkApplicationLinkHttp safely follows legitimate redirects within max limit", async () => {
    let step = 0;
    const mockFetch: typeof fetch = async () => {
      step++;
      if (step === 1) {
        return new Response(null, {
          status: 301,
          headers: { location: "https://redirected.example.com/final" },
        });
      }
      return new Response(null, { status: 200 });
    };

    const result = await checkApplicationLinkHttp("https://short.example.com/job", {
      fetchFn: mockFetch,
      maxRedirects: 3,
    });
    assert.equal(result.reachable, true);
    assert.equal(result.status, 200);
    assert.equal(result.redirectsFollowed, 1);
    assert.equal(result.finalUrl, "https://redirected.example.com/final");
  });

  it("checkApplicationLinkHttp blocks SSRF redirect to internal metadata endpoint", async () => {
    const mockFetch: typeof fetch = async () => {
      return new Response(null, {
        status: 302,
        headers: { location: "http://169.254.169.254/latest/meta-data/" },
      });
    };

    const result = await checkApplicationLinkHttp("https://sneaky.example.com/redirect", {
      fetchFn: mockFetch,
    });
    assert.equal(result.reachable, false);
    assert.match(result.reason ?? "", /Redirect blocked by security check/);
  });

  it("checkApplicationLinkHttp detects redirect loops exceeding maxRedirects", async () => {
    let redirects = 0;
    const mockFetch: typeof fetch = async () => {
      redirects++;
      return new Response(null, {
        status: 302,
        headers: { location: `https://loop.example.com/step/${redirects}` },
      });
    };

    const result = await checkApplicationLinkHttp("https://loop.example.com/step/0", {
      fetchFn: mockFetch,
      maxRedirects: 2,
    });
    assert.equal(result.reachable, false);
    assert.match(result.reason ?? "", /Exceeded maximum redirect limit of 2/);
  });

  it("checkApplicationLinkHttp retries transient errors and succeeds on retry", async () => {
    let attempts = 0;
    const mockFetch: typeof fetch = async () => {
      attempts++;
      if (attempts === 1) {
        throw new Error("ETIMEDOUT");
      }
      return new Response(null, { status: 200 });
    };

    const result = await checkApplicationLinkHttp("https://transient.example.com/job", {
      fetchFn: mockFetch,
      retries: 1,
    });
    assert.equal(result.reachable, true);
    assert.equal(result.status, 200);
    assert.equal(attempts, 2);
  });

  it("checkApplicationLinkHttp returns unreachable on 404 Not Found", async () => {
    const mockFetch: typeof fetch = async () => {
      return new Response(null, { status: 404, statusText: "Not Found" });
    };

    const result = await checkApplicationLinkHttp("https://dead.example.com/job/gone", {
      fetchFn: mockFetch,
    });
    assert.equal(result.reachable, false);
    assert.equal(result.status, 404);
  });

  it("verifyOpportunityListingHttp combines HTTP reachability with trust rules", async () => {
    const mockFetch: typeof fetch = async () => new Response(null, { status: 200 });

    const verified = await verifyOpportunityListingHttp(
      {
        url: "https://jobs.example.com/123",
        deadline: "2027-01-01T00:00:00Z",
        last_seen_at: new Date().toISOString(),
      },
      new Date(),
      { fetchFn: mockFetch },
    );
    assert.equal(verified.status, "verified");
    assert.equal(verified.valid, true);

    const dead = await verifyOpportunityListingHttp(
      {
        url: "https://jobs.example.com/123",
        deadline: "2027-01-01T00:00:00Z",
        last_seen_at: new Date().toISOString(),
      },
      new Date(),
      { fetchFn: async () => new Response(null, { status: 410 }) },
    );
    assert.equal(dead.status, "invalid_url");
    assert.equal(dead.valid, false);
  });
});

describe("Timezone & Date-Only Deadline Filtering", () => {
  it("getDbDeadlineCutoff returns the current date in Asia/Karachi (PKT)", () => {
    // 2026-11-28 20:00:00 UTC = 2026-11-29 01:00:00 PKT (UTC+5)
    const lateUtc = new Date("2026-11-28T20:00:00.000Z");
    assert.equal(getDbDeadlineCutoff(lateUtc), "2026-11-29");

    // 2026-11-29 04:00:00 UTC = 2026-11-29 09:00:00 PKT
    const morningUtc = new Date("2026-11-29T04:00:00.000Z");
    assert.equal(getDbDeadlineCutoff(morningUtc), "2026-11-29");
  });

  it("preserves date-only deadlines through the full PKT day without premature exclusion", () => {
    // Current time: 2026-11-29 at 10:00 AM PKT (05:00 UTC)
    const midDayPkt = new Date("2026-11-29T05:00:00.000Z");
    const cutoff = getDbDeadlineCutoff(midDayPkt);
    assert.equal(cutoff, "2026-11-29");

    // In SQL: `deadline.gte.2026-11-29`
    // An opportunity with date-only deadline "2026-11-29":
    const opp = {
      deadline: "2026-11-29",
      source: "devpost",
    };

    // DB condition matches ("2026-11-29" >= "2026-11-29")
    assert.equal(opp.deadline >= cutoff, true);

    // In-memory verification: deadline is extended to 23:59:59.999+05:00
    // so at 10:00 AM PKT, it is NOT expired!
    const expiredCheck = isOpportunityExpired(opp, midDayPkt);
    assert.equal(expiredCheck.expired, false);

    // After 23:59:59 PKT (e.g. 2026-11-29 19:01 UTC = 2026-11-30 00:01 PKT), it becomes expired
    const nextDayPkt = new Date("2026-11-29T19:01:00.000Z");
    const expiredNextDay = isOpportunityExpired(opp, nextDayPkt);
    assert.equal(expiredNextDay.expired, true);
  });
});

describe("DNS-Level SSRF Protection & Link Verification", () => {
  it("isPrivateIp correctly identifies all private, loopback, link-local, and reserved IPv4/IPv6 ranges", () => {
    // Private IPv4 ranges
    assert.equal(isPrivateIp("127.0.0.1"), true);
    assert.equal(isPrivateIp("127.255.255.255"), true);
    assert.equal(isPrivateIp("10.0.0.1"), true);
    assert.equal(isPrivateIp("10.254.254.254"), true);
    assert.equal(isPrivateIp("172.16.0.1"), true);
    assert.equal(isPrivateIp("172.31.255.255"), true);
    assert.equal(isPrivateIp("192.168.0.1"), true);
    assert.equal(isPrivateIp("192.168.254.254"), true);
    assert.equal(isPrivateIp("169.254.169.254"), true); // AWS/GCP/Azure instance metadata
    assert.equal(isPrivateIp("100.64.0.1"), true); // CGNAT
    assert.equal(isPrivateIp("100.127.255.255"), true);
    assert.equal(isPrivateIp("0.0.0.0"), true);
    assert.equal(isPrivateIp("224.0.0.1"), true); // Multicast
    assert.equal(isPrivateIp("240.0.0.1"), true); // Reserved

    // Public IPv4
    assert.equal(isPrivateIp("8.8.8.8"), false);
    assert.equal(isPrivateIp("1.1.1.1"), false);
    assert.equal(isPrivateIp("142.250.190.46"), false);
    assert.equal(isPrivateIp("172.15.255.255"), false);
    assert.equal(isPrivateIp("172.32.0.1"), false);

    // Private IPv6 & mapped
    assert.equal(isPrivateIp("::1"), true);
    assert.equal(isPrivateIp("::"), true);
    assert.equal(isPrivateIp("fc00::1"), true);
    assert.equal(isPrivateIp("fd12:3456:789a::1"), true);
    assert.equal(isPrivateIp("fe80::1"), true);
    assert.equal(isPrivateIp("::ffff:127.0.0.1"), true);
    assert.equal(isPrivateIp("::ffff:192.168.1.1"), true);
    assert.equal(isPrivateIp("::ffff:169.254.169.254"), true);

    // Public IPv6
    assert.equal(isPrivateIp("2606:4700:4700::1111"), false);
    assert.equal(isPrivateIp("2001:4860:4860::8888"), false);
  });

  it("resolveAndValidateHost blocks DNS rebinding / hostnames resolving to private IPs", async () => {
    // Legitimate public domain with public IP
    const safeLookup = async () => [{ address: "93.184.216.34", family: 4 }];
    const safeCheck = await resolveAndValidateHost("example.com", safeLookup);
    assert.equal(safeCheck.safe, true);

    // Rebinding attack: Domain looks public, but DNS resolves to 127.0.0.1
    const rebindingLookup = async () => [{ address: "127.0.0.1", family: 4 }];
    const rebindCheck = await resolveAndValidateHost("sneaky-rebind.com", rebindingLookup);
    assert.equal(rebindCheck.safe, false);
    assert.match(rebindCheck.reason ?? "", /resolved to private\/restricted IP '127.0.0.1'/);

    // Rebinding attack: Domain resolves to AWS/GCP cloud metadata IP
    const metadataLookup = async () => [{ address: "169.254.169.254", family: 4 }];
    const metaCheck = await resolveAndValidateHost("cloud-meta.attacker.com", metadataLookup);
    assert.equal(metaCheck.safe, false);
    assert.match(metaCheck.reason ?? "", /169.254.169.254/);
  });

  it("checkApplicationLinkHttp enforces DNS-level SSRF check on initial fetch and redirect hops", async () => {
    // 1. Initial DNS check blocks connection before fetch is attempted
    let fetchCalled = false;
    const mockFetch: typeof fetch = async () => {
      fetchCalled = true;
      return new Response(null, { status: 200 });
    };

    const privateDns = async () => [{ address: "10.0.0.5", family: 4 }];
    const res1 = await checkApplicationLinkHttp("https://api.internal-tool.com/jobs", {
      fetchFn: mockFetch,
      dnsLookup: privateDns,
    });
    assert.equal(res1.reachable, false);
    assert.equal(fetchCalled, false);
    assert.match(res1.reason ?? "", /resolved to private\/restricted IP '10.0.0.5'/);

    // 2. Redirect DNS check blocks connection when redirect target resolves to private IP
    const mockRedirectFetch: typeof fetch = async (url) => {
      const urlStr = String(url);
      if (urlStr.includes("initial")) {
        return new Response(null, {
          status: 302,
          headers: { location: "https://evil-redirect.com/secret" },
        });
      }
      return new Response(null, { status: 200 });
    };

    const redirectDns = async (h: string) => {
      if (h.includes("evil-redirect")) {
        return [{ address: "192.168.1.100", family: 4 }];
      }
      return [{ address: "93.184.216.34", family: 4 }];
    };

    const res2 = await checkApplicationLinkHttp("https://public-site.com/initial", {
      fetchFn: mockRedirectFetch,
      dnsLookup: redirectDns,
    });
    assert.equal(res2.reachable, false);
    assert.match(res2.reason ?? "", /Redirect blocked by DNS SSRF check/);
  });
});

describe("Ingestion HTTP Link Verification Integration", () => {
  it("syncFetchPhase filters unreachable links and updates redirected URLs using httpLinkVerifier", async () => {
    const makeBuilder = () => {
      const b: Record<string, unknown> = {
        insert: () => ({ select: () => ({ single: () => Promise.resolve({ data: { id: "run-1" }, error: null }) }) }),
        select: () => b,
        in: () => b,
        gte: () => b,
        gt: () => b,
        lte: () => b,
        lt: () => b,
        eq: () => b,
        not: () => b,
        is: () => b,
        overlaps: () => Promise.resolve({ data: [], error: null }),
        order: () => b,
        limit: () => Promise.resolve({ data: [], error: null }),
        range: () => Promise.resolve({ data: [], error: null }),
        update: () => b,
        upsert: () => Promise.resolve({ error: null }),
        delete: () => b,
        then: (resolve: (v: unknown) => void) => resolve({ data: [], error: null }),
      };
      return b;
    };
    const mockAdmin = { from: () => makeBuilder() } as unknown as never;

    const items = [
      {
        source: "devpost",
        external_id: "dead-job",
        title: "Dead Job Posting",
        category: "internships" as const,
        url: "https://example.com/dead",
        deadline: "2027-01-01T00:00:00Z",
        tags: ["software"],
      },
      {
        source: "devpost",
        external_id: "alive-job",
        title: "Alive Job Posting",
        category: "internships" as const,
        url: "https://example.com/alive",
        deadline: "2027-01-01T00:00:00Z",
        tags: ["software"],
      },
    ];

    const verifier = async (url: string) => {
      if (url.includes("dead")) {
        return { reachable: false, redirectsFollowed: 0, reason: "404 Not Found" };
      }
      return { reachable: true, redirectsFollowed: 1, finalUrl: "https://example.com/alive/canonical" };
    };

    const res = await syncFetchPhase(mockAdmin, {
      tier: "fast",
      pruneMode: "immediate",
      fetchOverride: async () => ({
        items: items as unknown as OpportunityInput[],
        results: [{ source: "devpost", ok: true, count: 2 }],
      }),
      httpLinkVerifier: verifier,
    });

    const devpostStat = res.results.find((r) => r.source === "devpost");
    assert.equal(devpostStat?.inserted, 1);
  });
});

describe("Query Top Matches Limit & Active Listing Filtering", () => {
  it("getTopMatches filters expired and stale listings before applying limit", async () => {
    // Generate 10 mock listings: 5 expired, 5 active
    const mockMatches = Array.from({ length: 10 }).map((_, i) => ({
      score: 90 - i,
      reasons: ["Strong match"],
      opportunity: {
        id: `opp-${i}`,
        source: "remotive",
        category: "internships",
        title: `Software Engineer Intern ${i}`,
        url: `https://example.com/job-${i}`,
        open_to_pakistan: "yes",
        deadline: i < 5 ? "2025-01-01T00:00:00Z" : "2027-01-01T00:00:00Z",
        created_at: new Date().toISOString(),
        last_seen_at: new Date().toISOString(),
      },
    }));

    const mockSupabase = {
      from: () => ({
        select: () => ({
          eq: () => ({
            order: () => ({
              limit: (fetchLimit: number) => {
                assert.ok(fetchLimit >= 15, "Should fetch larger candidate pool before slicing");
                return Promise.resolve({ data: mockMatches, error: null });
              },
            }),
          }),
        }),
      }),
    } as unknown as never;

    const results = await getTopMatches(mockSupabase, "user-123", 5);
    // Even though first 5 in DB are expired, the user gets all 5 active opportunities!
    assert.equal(results.length, 5);
    for (const opp of results) {
      assert.equal(opp.deadline, "2027-01-01T00:00:00Z");
    }
  });
});

describe("Harden Account Deletion Verification & Error Inspection", () => {
  it("never reports success if any storage, table, or auth deletion fails", async () => {
    // 1. Storage failure returns success: false
    const storageFailAdmin = {
      storage: {
        from: () => ({
          list: async () => ({ data: null, error: { message: "Storage permission denied" } }),
          remove: async () => ({ data: [], error: null }),
        }),
      },
    } as unknown as never;
    const res1 = await deleteUserAccount("user-1", storageFailAdmin);
    assert.equal(res1.success, false);
    assert.match(res1.error ?? "", /Failed to remove avatar storage files/);

    // 2. Database table deletion error returns success: false
    const dbFailAdmin = {
      storage: {
        from: () => ({
          list: async () => ({ data: [], error: null }),
          remove: async () => ({ data: [], error: null }),
        }),
      },
      from: (table: string) => ({
        delete: () => ({
          eq: async () => {
            if (table === "profiles") {
              return { error: { message: "Foreign key constraint failed" } };
            }
            return { error: null };
          },
        }),
      }),
    } as unknown as never;
    const res2 = await deleteUserAccount("user-2", dbFailAdmin);
    assert.equal(res2.success, false);
    assert.match(res2.error ?? "", /Failed to delete from profiles/);

    // 3. Auth deletion failure returns success: false
    const authFailAdmin = {
      storage: {
        from: () => ({
          list: async () => ({ data: [], error: null }),
          remove: async () => ({ data: [], error: null }),
        }),
      },
      from: () => ({
        delete: () => ({
          eq: async () => ({ error: null }),
        }),
      }),
      auth: {
        admin: {
          deleteUser: async () => ({ error: { message: "User not found in auth" } }),
        },
      },
    } as unknown as never;
    const res3 = await deleteUserAccount("user-3", authFailAdmin);
    assert.equal(res3.success, false);
    assert.match(res3.error ?? "", /User not found in auth/);

    // 4. Residual record verification: returns success: false if rows remain
    const residualAdmin = {
      storage: {
        from: () => ({
          list: async () => ({ data: [], error: null }),
          remove: async () => ({ data: [], error: null }),
        }),
      },
      from: (table: string) => ({
        delete: () => ({
          eq: async () => ({ error: null }),
        }),
        select: () => ({
          eq: () => ({
            limit: async () => {
              if (table === "saved_opportunities") {
                return { data: [{ user_id: "user-4" }], error: null }; // residual row
              }
              return { data: [], error: null };
            },
            maybeSingle: async () => ({ data: null, error: null }),
          }),
        }),
      }),
      auth: {
        admin: {
          deleteUser: async () => ({ error: null }),
          getUserById: async () => ({ data: { user: null } }),
        },
      },
    } as unknown as never;
    const res4 = await deleteUserAccount("user-4", residualAdmin);
    assert.equal(res4.success, false);
    assert.match(res4.error ?? "", /Residual records remained in saved_opportunities/);
  });
});
