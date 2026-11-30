import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { BlockedError, DisallowedError } from "../src/lib/sources/polite";

describe("B2: sitemap discovery & GDG Pakistan event sitemaps", () => {
  it("T-B2.1: discoverSitemapUrls follows allow-listed child sitemaps, skips disallowed/blocked, and respects maxUrls cap", async () => {
    const sitemapMod = (await import("../src/lib/sources/sitemap")) as {
      discoverSitemapUrls: (opts: {
        indexUrl: string;
        childSitemapFilter: (url: string) => boolean;
        urlFilter: (url: string) => boolean;
        maxUrls?: number;
        seenHashes?: ReadonlySet<string>;
        fetchText?: (url: string, opts?: { accept?: string; timeoutMs?: number }) => Promise<string>;
      }) => Promise<{ urls: string[]; skippedSeen: number; blockedCount: number; disallowedCount: number }>;
    };

    const fetched: string[] = [];
    const mockFetch = async (url: string) => {
      fetched.push(url);
      if (url === "https://gdg.community.dev/sitemap.xml") {
        return `<?xml version="1.0" encoding="UTF-8"?>
          <sitemapindex>
            <sitemap><loc>https://gdg.community.dev/sitemap-events-2027-01.xml</loc></sitemap>
            <sitemap><loc>https://gdg.community.dev/sitemap-events-2026-12.xml</loc></sitemap>
            <sitemap><loc>https://gdg.community.dev/sitemap-forums.xml</loc></sitemap>
          </sitemapindex>`;
      }
      if (url === "https://gdg.community.dev/sitemap-events-2026-12.xml") {
        return `<urlset>
          <url><loc>https://gdg.community.dev/events/details/google-gdg-cloud-lahore-presents-devfest-cloud-lahore-2026/</loc></url>
          <url><loc>https://gdg.community.dev/events/details/google-gdg-peshawar-presents-devfest-peshawar-2026/</loc></url>
          <url><loc>https://gdg.community.dev/api/events/secret</loc></url>
          <url><loc>https://gdg.community.dev/events/details/google-gdg-islamabad-presents-devfest-2026/</loc></url>
        </urlset>`;
      }
      if (url === "https://gdg.community.dev/sitemap-events-2027-01.xml") {
        throw new BlockedError(url, "HTTP 403");
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    const res = await sitemapMod.discoverSitemapUrls({
      indexUrl: "https://gdg.community.dev/sitemap.xml",
      childSitemapFilter: (u) => /\/sitemap-events-\d{4}-\d{2}\.xml$/.test(u),
      urlFilter: (u) => {
        if (u.includes("/api/") || u.includes("/gql/")) throw new DisallowedError(u);
        return u.startsWith("https://gdg.community.dev/events/details/");
      },
      maxUrls: 2,
      fetchText: mockFetch,
    });

    assert.equal(fetched.includes("https://gdg.community.dev/sitemap-forums.xml"), false, "must ignore non-allow-listed child sitemaps");
    assert.equal(res.urls.length, 2, "must enforce maxUrls cap");
    assert.equal(res.blockedCount, 1, "must count BlockedError on child sitemap without crashing");
  });

  it("T-B2.2: skips seenHashes and rejects false-positive non-Pakistan GDG slugs like parnaiba", async () => {
    const sitemapMod = (await import("../src/lib/sources/sitemap")) as {
      discoverSitemapUrls: (opts: {
        indexUrl: string;
        childSitemapFilter: (url: string) => boolean;
        urlFilter: (url: string) => boolean;
        seenHashes?: ReadonlySet<string>;
        fetchText?: (url: string) => Promise<string>;
      }) => Promise<{ urls: string[]; skippedSeen: number }>;
      urlHash: (url: string) => string;
    };
    const gdgMod = (await import("../src/lib/sources/gdg")) as {
      isPakistanGdgEventUrl: (url: string) => boolean;
    };

    assert.equal(
      gdgMod.isPakistanGdgEventUrl("https://gdg.community.dev/events/details/google-gdg-parnaiba-presents-devfest-parnaiba-2026/"),
      false,
    );
    assert.equal(
      gdgMod.isPakistanGdgEventUrl("https://gdg.community.dev/events/details/google-gdg-cloud-lahore-presents-devfest-cloud-lahore-2026/"),
      true,
    );
    assert.equal(
      gdgMod.isPakistanGdgEventUrl("https://gdg.community.dev/events/details/google-gdg-peshawar-presents-devfest-peshawar-2026/"),
      true,
    );
    assert.equal(
      gdgMod.isPakistanGdgEventUrl(
        "https://gdg.community.dev/events/details/google-gdg-on-campus-comsats-university-islamabad-attock-campus-attock-pakistan-presents-hacksphere-2026ai-hackathon/",
      ),
      true,
    );

    const seenUrl = "https://gdg.community.dev/events/details/google-gdg-cloud-lahore-presents-devfest-cloud-lahore-2026/";
    const seenHashes = new Set([sitemapMod.urlHash(seenUrl)]);
    const res = await sitemapMod.discoverSitemapUrls({
      indexUrl: "https://gdg.community.dev/sitemap.xml",
      childSitemapFilter: () => true,
      urlFilter: gdgMod.isPakistanGdgEventUrl,
      seenHashes,
      fetchText: async (u) =>
        u.endsWith("sitemap.xml")
          ? `<sitemapindex><sitemap><loc>https://gdg.community.dev/sitemap-events-2026-12.xml</loc></sitemap></sitemapindex>`
          : `<urlset>
              <url><loc>${seenUrl}</loc></url>
              <url><loc>https://gdg.community.dev/events/details/google-gdg-peshawar-presents-devfest-peshawar-2026/</loc></url>
              <url><loc>https://gdg.community.dev/events/details/google-gdg-parnaiba-presents-devfest-parnaiba-2026/</loc></url>
            </urlset>`,
    });

    assert.deepEqual(res.urls, ["https://gdg.community.dev/events/details/google-gdg-peshawar-presents-devfest-peshawar-2026/"]);
    assert.equal(res.skippedSeen, 1);
  });

  it("T-B2.3: fetchGdgPakistanWithCheckpoint discovers from event sitemaps and returns partial checkpointed events on budget expiry", async () => {
    const gdgMod = (await import("../src/lib/sources/gdg")) as {
      fetchGdgPakistanWithCheckpoint: (opts?: {
        fetchText?: (url: string, opts?: { accept?: string; timeoutMs?: number }) => Promise<string>;
        totalBudgetMs?: number;
        cursor?: string | null;
        now?: Date;
      }) => Promise<{
        items: Array<{ external_id: string; title: string; category: string }>;
        nextCursor: string | null;
        partial?: boolean;
        seenUrls?: Array<{ url: string; status: string }>;
      }>;
    };

    const futureStart = new Date(Date.now() + 7 * 86_400_000).toISOString();
    const makeEventHtml = (id: number, title: string, url: string) =>
      `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
        props: {
          pageProps: {
            customBlockData: {
              eventData: {
                id,
                title,
                start_date: futureStart,
                chapter_title: "GDG Lahore",
                venue_city: "Lahore",
                audience_type: "IN_PERSON",
                url,
              },
            },
          },
        },
      })}</script>`;

    const ev1 = "https://gdg.community.dev/events/details/google-gdg-lahore-presents-devfest-2026/";
    const ev2 = "https://gdg.community.dev/events/details/google-gdg-peshawar-presents-build-with-ai-2026/";

    const mockFetch = async (url: string) => {
      if (url === "https://gdg.community.dev/sitemap.xml") {
        return `<sitemapindex><sitemap><loc>https://gdg.community.dev/sitemap-events-2026-12.xml</loc></sitemap></sitemapindex>`;
      }
      if (url === "https://gdg.community.dev/sitemap-events-2026-12.xml") {
        return `<urlset><url><loc>${ev1}</loc></url><url><loc>${ev2}</loc></url></urlset>`;
      }
      if (url === ev1) {
        await new Promise((r) => setTimeout(r, 35));
        return makeEventHtml(101, "DevFest Lahore 2026", ev1);
      }
      if (url === ev2) {
        return makeEventHtml(102, "Build with AI Peshawar", ev2);
      }
      return "";
    };

    const run1 = await gdgMod.fetchGdgPakistanWithCheckpoint({
      fetchText: mockFetch,
      totalBudgetMs: 25,
      now: new Date("2026-11-27T12:00:00Z"),
    });
    assert.equal(run1.items.length, 1);
    assert.equal(run1.items[0]?.title, "DevFest Lahore 2026");
    assert.equal(run1.partial, true);
    assert.equal(run1.nextCursor, `url:${ev2}`);
    assert.ok((run1.seenUrls ?? []).some((s) => s.url === ev1 && s.status === "ok"));

    const run2 = await gdgMod.fetchGdgPakistanWithCheckpoint({
      fetchText: mockFetch,
      totalBudgetMs: 5_000,
      cursor: run1.nextCursor,
      now: new Date("2026-11-27T12:00:00Z"),
    });
    assert.equal(run2.items.length, 1);
    assert.equal(run2.items[0]?.title, "Build with AI Peshawar");
    assert.equal(run2.partial, false);
    assert.equal(run2.nextCursor, null);
  });
});
