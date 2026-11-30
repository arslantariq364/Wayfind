import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { dedupeCrossSource } from "../src/lib/opportunity-trust";
import { sourceLabel } from "../src/lib/opportunity-facts";
import { SOURCE_CATEGORIES, verifiedCategory } from "../src/lib/source-categories";
import { getCurated } from "../src/lib/sources/curated";

describe("Coverage expansion sources (AtCoder, CNCF, OpenData PK, Working Nomads, WeWorkRemotely)", () => {
  it("atcoder parses upcoming contests table and skips past contests", async () => {
    const mod = (await import("../src/lib/sources/atcoder")) as {
      fetchAtCoder: (opts?: { fetchText?: (url: string) => Promise<string>; now?: Date }) => Promise<
        Array<{
          source: string;
          external_id: string;
          category: string;
          title: string;
          url: string;
          starts_at: string | null;
          ends_at?: string | null;
          open_to_pakistan?: string;
          cost_kind?: string;
        }>
      >;
    };

    const html = `
      <div id="contest-table-upcoming">
        <tbody>
          <tr>
            <td class="text-center"><time class="fixtime fixtime-full">2026-11-28 21:00:00+0900</time></td>
            <td><span title="Algorithm">A</span> <a href="/contests/abc486">AtCoder Beginner Contest 486</a></td>
            <td class="text-center">01:40</td>
            <td class="text-center"> - 1999</td>
          </tr>
          <tr>
            <td class="text-center"><time class="fixtime fixtime-full">2026-11-20 21:00:00+0900</time></td>
            <td><span title="Algorithm">A</span> <a href="/contests/abc485">Past Contest</a></td>
            <td class="text-center">01:40</td>
            <td class="text-center">All</td>
          </tr>
        </tbody>
      </div>
    `;

    const items = await mod.fetchAtCoder({
      fetchText: async () => html,
      now: new Date("2026-11-27T12:00:00Z"),
    });
    assert.equal(items.length, 1);
    assert.equal(items[0]?.source, "atcoder");
    assert.equal(items[0]?.external_id, "abc486");
    assert.equal(items[0]?.category, "competitions");
    assert.equal(items[0]?.url, "https://atcoder.jp/contests/abc486");
    assert.equal(items[0]?.open_to_pakistan, "yes");
    assert.equal(items[0]?.cost_kind, "free_programme");
    assert.equal(items[0]?.starts_at, "2026-11-28T12:00:00.000Z");
    assert.equal(items[0]?.ends_at, "2026-11-28T13:40:00.000Z");
  });

  it("cncf discovers Pakistan & online events from sitemap-events-YYYY-MM.xml", async () => {
    const mod = (await import("../src/lib/sources/cncf")) as {
      fetchCncfEvents: (opts?: {
        fetchText?: (url: string) => Promise<string>;
        now?: Date;
      }) => Promise<Array<{ source: string; category: string; title: string; is_remote: boolean; open_to_pakistan?: string }>>;
    };

    const future = "2026-12-15T14:00:00Z";
    const evOnline = "https://community2.cncf.io/events/details/cncf-cncf-online-programs-presents-kube-ai/";
    const evLahore = "https://community2.cncf.io/events/details/cncf-kcd-lahore-presents-kcd-lahore-2026/";
    const evIgnored = "https://community2.cncf.io/events/details/cncf-kcd-munich-presents-kcd-munich-2026/";

    const makeHtml = (id: number, title: string, city: string, audience: string, url: string) =>
      `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
        props: {
          pageProps: {
            customBlockData: {
              eventData: {
                id,
                title,
                start_date: future,
                chapter_title: city ? "KCD Lahore" : "CNCF Online",
                venue_city: city,
                audience_type: audience,
                url,
              },
            },
          },
        },
      })}</script>`;

    const items = await mod.fetchCncfEvents({
      now: new Date("2026-11-27T12:00:00Z"),
      fetchText: async (url) => {
        if (url === "https://community.cncf.io/sitemap.xml") {
          return `<sitemapindex><sitemap><loc>https://community2.cncf.io/sitemap-events-2026-12.xml</loc></sitemap></sitemapindex>`;
        }
        if (url === "https://community2.cncf.io/sitemap-events-2026-12.xml") {
          return `<urlset><url><loc>${evOnline}</loc></url><url><loc>${evLahore}</loc></url><url><loc>${evIgnored}</loc></url></urlset>`;
        }
        if (url === evOnline) return makeHtml(1, "CNCF Kube AI Webinar", "", "VIRTUAL", evOnline);
        if (url === evLahore) return makeHtml(2, "KCD Lahore 2026", "Lahore", "IN_PERSON", evLahore);
        throw new Error(`Unexpected URL ${url}`);
      },
    });

    assert.equal(items.length, 2);
    assert.equal(items[0]?.source, "cncf");
    assert.equal(items[0]?.category, "events");
    assert.equal(items[0]?.open_to_pakistan, "yes");
  });

  it("opendata maps CKAN datasets strictly under research with open_to_pakistan=yes", async () => {
    const mod = (await import("../src/lib/sources/opendata")) as {
      fetchOpenDataPakistan: (opts?: { fetchJSON?: (url: string) => Promise<unknown> }) => Promise<
        Array<{ source: string; category: string; url: string; open_to_pakistan?: string; deadline_state?: string }>
      >;
    };

    const items = await mod.fetchOpenDataPakistan({
      fetchJSON: async () => ({
        success: true,
        result: {
          results: [
            {
              id: "ds-1",
              name: "pakistan-sign-language-dataset",
              title: "Pakistan Sign Language Dataset",
              notes: "Annotated dataset for PSL recognition research.",
              organization: { title: "Open Data Pakistan" },
              metadata_modified: "2026-11-01T00:00:00",
              tags: [{ display_name: "AI" }],
            },
          ],
        },
      }),
    });

    assert.equal(items.length, 1);
    assert.equal(items[0]?.source, "opendata");
    assert.equal(items[0]?.category, "research");
    assert.equal(items[0]?.url, "https://opendata.com.pk/dataset/pakistan-sign-language-dataset");
    assert.equal(items[0]?.open_to_pakistan, "yes");
    assert.equal(items[0]?.deadline_state, "check_source");
  });

  it("workingnomads & weworkremotely filter tech roles, set free_to_apply, and infer Pakistan eligibility honestly", async () => {
    const wn = (await import("../src/lib/sources/workingnomads")) as {
      fetchWorkingNomads: (opts?: { fetchJSON?: (url: string) => Promise<unknown> }) => Promise<
        Array<{ source: string; category: string; cost_kind?: string; open_to_pakistan?: string }>
      >;
    };
    const wwr = (await import("../src/lib/sources/weworkremotely")) as {
      fetchWeWorkRemotely: (opts?: { fetchText?: (url: string) => Promise<string> }) => Promise<
        Array<{ source: string; category: string; cost_kind?: string; open_to_pakistan?: string; title: string }>
      >;
    };

    const wnItems = await wn.fetchWorkingNomads({
      fetchJSON: async () => [
        {
          url: "https://www.workingnomads.com/job/go/1/",
          title: "Senior Backend Engineer",
          company_name: "GlobalCo",
          category_name: "Development",
          location: "Anywhere",
          tags: "node,postgres",
          description: "<p>Build APIs</p>",
          pub_date: "2026-11-27T04:46:53-05:00",
        },
        {
          url: "https://www.workingnomads.com/job/go/2/",
          title: "Business Development Representative",
          company_name: "SalesCo",
          category_name: "Sales",
          location: "Global",
          description: "<p>Sales</p>",
        },
      ],
    });
    assert.equal(wnItems.length, 1);
    assert.equal(wnItems[0]?.cost_kind, "free_to_apply");
    assert.equal(wnItems[0]?.open_to_pakistan, "yes");

    const rss = `<?xml version="1.0" encoding="UTF-8"?><rss><channel>
      <item>
        <title>OpenTrain AI: Full-Stack Engineer Intern</title>
        <region>Anywhere in the World</region>
        <link>https://weworkremotely.com/remote-jobs/opentrain-fullstack-intern</link>
        <pubDate>Thu, 26 Nov 2026 12:00:00 +0000</pubDate>
        <description>&lt;p&gt;TypeScript &amp; React internship&lt;/p&gt;</description>
      </item>
      <item>
        <title>USCo: Staff Security Engineer</title>
        <region>USA Only</region>
        <link>https://weworkremotely.com/remote-jobs/usco-security</link>
        <pubDate>Thu, 26 Nov 2026 12:00:00 +0000</pubDate>
        <description>&lt;p&gt;Security&lt;/p&gt;</description>
      </item>
    </channel></rss>`;

    const wwrItems = await wwr.fetchWeWorkRemotely({ fetchText: async () => rss });
    assert.equal(wwrItems.length, 2);
    assert.equal(wwrItems[0]?.category, "internships");
    assert.equal(wwrItems[0]?.cost_kind, "free_to_apply");
    assert.equal(wwrItems[0]?.open_to_pakistan, "yes");
    assert.equal(wwrItems[1]?.open_to_pakistan, "no");
  });

  it("curated expansion includes verified NICs, P@SHA, global research, MLH Fellowship, and global scholarships with unique URLs", () => {
    const items = getCurated();
    const expected = [
      "nic-lahore",
      "nic-karachi",
      "nic-peshawar",
      "pasha-ict-awards",
      "advent-of-code",
      "cses-problemset",
      "cern-openlab",
      "eth-zurich-ssrf",
      "ist-austria-isternship",
      "desy-summer",
      "mlh-fellowship",
      "schwarzman-scholars",
      "adb-japan-scholarship",
      "isdb-scholarships",
      "lums-nop",
    ];
    for (const id of expected) {
      const item = items.find((i) => i.external_id === id);
      assert.ok(item, `Missing curated item ${id}`);
      assert.equal(item.deadline_state, "check_source");
      assert.ok(item.url.startsWith("https://"));
    }
    assert.equal(dedupeCrossSource(items).length, items.length);

    for (const id of ["atcoder", "cncf", "opendata", "workingnomads", "weworkremotely"]) {
      assert.ok(id in SOURCE_CATEGORIES, `${id} must be in SOURCE_CATEGORIES`);
      assert.notEqual(sourceLabel(id), id, `${id} must have a SOURCE_LABELS entry`);
    }
    assert.equal(verifiedCategory("opendata", "scholarships"), "research");
  });
});
