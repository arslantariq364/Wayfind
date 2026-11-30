import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parsePeriod } from "../src/lib/sources/devpost";
import { statesWorldwideEligibility } from "../src/lib/sources/unstop";
import { pakistanPlace } from "../src/lib/sources/pakistan";
import { mlhSeason, fetchMlh } from "../src/lib/sources/mlh";
import { fetchMicrosoftLearn } from "../src/lib/sources/mslearn";
import { fetchClist, fetchCodeforces, clistLink } from "../src/lib/sources/contests";
import { getCurated } from "../src/lib/sources/curated";
import { fetchGdgPakistan } from "../src/lib/sources/gdg";
import { looksLikeChallenge } from "../src/lib/sources/polite";
import { opportunityTiming } from "../src/lib/opportunity-facts";
import { dedupeCrossSource } from "../src/lib/opportunity-trust";

describe("existing source helpers", () => {
  it("parsePeriod parses Devpost ranges", () => {
    const [s, e] = parsePeriod("Oct 30 - Dec 04, 2026");
    assert.equal(s?.toISOString(), "2026-10-30T00:00:00.000Z");
    assert.equal(e?.toISOString(), "2026-12-04T23:59:00.000Z");
  });

  it("statesWorldwideEligibility rejects false friends and accepts explicit worldwide eligibility", () => {
    assert.equal(statesWorldwideEligibility("<p>Who can join: students worldwide.</p>"), true);
    assert.equal(statesWorldwideEligibility("<p>Open to all college students across 1st year, 2nd year.</p>"), false);
    assert.equal(statesWorldwideEligibility("<p>Built by founders worldwide.</p>"), false);
  });

  it("pakistanPlace validates Pakistani cities and keeps Hyderabad Pakistan-only", () => {
    assert.equal(pakistanPlace("Lahore"), "Lahore");
    assert.equal(pakistanPlace("Hyderabad"), null);
    assert.equal(pakistanPlace("Hyderabad, Pakistan"), "Hyderabad");
    assert.equal(pakistanPlace("Arcadia, California"), null);
  });

  it("clistLink repairs glued paths and falls back on foreign hosts", () => {
    assert.equal(clistLink("https://www.codechef.comSTART266", "codechef.com", "https://www.codechef.com/contests"), "https://www.codechef.com/START266");
    assert.equal(clistLink("https://evil.example/x", "codechef.com", "https://www.codechef.com/contests"), "https://www.codechef.com/contests");
  });

  it("mlhSeason computes Aug-Jul season year", () => {
    assert.equal(mlhSeason(new Date("2026-09-01T00:00:00Z")), 2027);
    assert.equal(mlhSeason(new Date("2026-03-01T00:00:00Z")), 2026);
  });
});

describe("Epic A curated & polite & GDG fixes", () => {
  it("curated items set deadline_state=check_source, fix ICPC Topi URL, mark DAAD RISE open_to_pakistan=no", () => {
    const prevToken = process.env.KAGGLE_API_TOKEN;
    delete process.env.KAGGLE_API_TOKEN;
    delete process.env.KAGGLE_USERNAME;
    delete process.env.KAGGLE_KEY;
    try {
      const items = getCurated();
      const chevening = items.find((i) => i.external_id === "chevening");
      assert.equal(chevening?.deadline_state, "check_source");

      const icpcTopi = items.find((i) => i.external_id === "icpc-asia-topi");
      assert.equal(icpcTopi?.url, "https://icpc.global/regionals/finder");
      assert.ok(!icpcTopi?.url.includes("2026"));

      const daad = items.find((i) => i.external_id === "daad-rise");
      assert.equal(daad?.open_to_pakistan, "no");

      assert.ok(items.some((i) => i.external_id === "kaggle-comps"));
    } finally {
      if (prevToken !== undefined) process.env.KAGGLE_API_TOKEN = prevToken;
    }
  });

  it("curated omits kaggle-comps when KAGGLE_API_TOKEN is configured", () => {
    const prev = process.env.KAGGLE_API_TOKEN;
    process.env.KAGGLE_API_TOKEN = "dummy-token";
    try {
      const items = getCurated();
      assert.equal(items.some((i) => i.external_id === "kaggle-comps"), false);
    } finally {
      if (prev === undefined) delete process.env.KAGGLE_API_TOKEN;
      else process.env.KAGGLE_API_TOKEN = prev;
    }
  });

  it("curated programmes whose own text names Pakistan are open to Pakistan; explicit no stays", () => {
    const items = getCurated();
    const fulbright = items.find((i) => i.external_id === "fulbright");
    assert.equal(fulbright?.open_to_pakistan, "yes");

    const daadRise = items.find((i) => i.external_id === "daad-rise");
    assert.equal(daadRise?.open_to_pakistan, "no");

    const googleGen = items.find((i) => i.external_id === "google-gen");
    assert.equal(googleGen?.open_to_pakistan, undefined);
  });

  it("looksLikeChallenge does not treat a plain 503 outage as a bot challenge", () => {
    const plain503 = new Response("Service Unavailable", { status: 503 });
    assert.equal(looksLikeChallenge(plain503, "Service Unavailable"), false);

    const cf503 = new Response("Just a moment...", { status: 503, headers: { "cf-mitigated": "challenge" } });
    assert.equal(looksLikeChallenge(cf503, "Just a moment..."), true);
  });

  it("fetchGdgPakistan returns partial checkpointed events when time budget expires", async () => {
    const future = new Date(Date.now() + 7 * 86_400_000).toISOString();
    const chapterHtml = (evUrl: string) =>
      `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
        props: { pageProps: { prerenderData: { upcomingEvents: { results: [{ title: "DevFest Lahore", start_date: future, url: evUrl }] } } } },
      })}</script>`;
    const eventHtml = (id: number, evUrl: string) =>
      `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
        props: {
          pageProps: {
            customBlockData: {
              eventData: {
                id,
                title: `DevFest Event ${id}`,
                start_date: future,
                venue_city: "Lahore",
                audience_type: "IN_PERSON",
                url: evUrl,
              },
            },
          },
        },
      })}</script>`;

    let calls = 0;
    const mockFetch = async (url: string) => {
      calls++;
      if (url.endsWith("/sitemap.xml")) return `<sitemapindex></sitemapindex>`;
      if (url.endsWith("/gdg-lahore/")) return chapterHtml("https://gdg.community.dev/events/101/");
      if (url.endsWith("/gdg-kolachi/")) return chapterHtml("https://gdg.community.dev/events/102/");
      if (url.endsWith("/events/101/")) {
        await new Promise((r) => setTimeout(r, 30));
        return eventHtml(101, url);
      }
      if (url.endsWith("/events/102/")) {
        await new Promise((r) => setTimeout(r, 120));
        return eventHtml(102, url);
      }
      return "";
    };

    const items = await fetchGdgPakistan({ fetchText: mockFetch, totalBudgetMs: 60 });
    assert.ok(items.length >= 1, "should return already-parsed events instead of throwing on budget");
    assert.ok(calls >= 2);
  });
});

describe("B3.2, B3.3 & B4: MS Learn expansion, fetcher hardening & Pakistan curated ecosystem", () => {
  it("T-B3.2a: fetchMicrosoftLearn expands roles, sets MAX_PATHS=360, drops parent-guardian, sets cost_kind/open_to_pakistan/posted_at", async () => {
    const validPaths = Array.from({ length: 380 }, (_, idx) => ({
      uid: `learn.path.${idx}`,
      title: `Azure Cloud & Security Path ${idx}`,
      summary: "Hands-on cloud engineering modules",
      url: `https://learn.microsoft.com/en-us/training/paths/p-${idx}?WT.mc_id=api_CatalogApi`,
      duration_in_minutes: 120,
      levels: ["beginner"],
      roles: [idx % 2 === 0 ? "administrator" : idx % 3 === 0 ? "security-operations-analyst" : "platform-engineer"],
      products: ["azure"],
      number_of_children: 5,
      popularity: 1000 - idx,
      last_modified: "2026-11-20T00:00:00Z",
    }));
    const excludedPath = {
      uid: "learn.parent.only",
      title: "Family Safety Guide",
      summary: "For parents and guardians",
      url: "https://learn.microsoft.com/en-us/training/paths/parent",
      duration_in_minutes: 30,
      levels: ["beginner"],
      roles: ["parent-guardian", "k-12-educator"],
      products: ["microsoft-365"],
      number_of_children: 2,
      popularity: 99999,
      last_modified: "2026-11-20T00:00:00Z",
    };

    const items = await fetchMicrosoftLearn({
      fetchJSON: async () => ({ learningPaths: [excludedPath, ...validPaths] }),
    });

    assert.equal(items.length, 360, "MAX_PATHS should be raised to 360");
    assert.equal(items.some((i) => i.external_id === "learn.parent.only"), false);
    assert.equal(items[0]?.cost_kind, "free_programme");
    assert.equal(items[0]?.open_to_pakistan, "yes");
    assert.equal(items[0]?.posted_at, "2026-11-20T00:00:00.000Z");
    assert.equal(items[0]?.url.includes("WT.mc_id"), false);
  });

  it("T-B3.3a & T-B3.3b & T-B3.3c: Unstop worldwide filter, Codeforces Typical languages label, MLH fail-closed, Sahiwal city", async () => {
    assert.equal(statesWorldwideEligibility("<p>Open to all college years across engineering.</p>"), false);
    assert.equal(statesWorldwideEligibility("<p>A global network of founders worldwide.</p>"), false);
    assert.equal(statesWorldwideEligibility("<p>Across India engineering colleges, worldwide exposure.</p>"), false);
    assert.equal(statesWorldwideEligibility("<p>Who can join: open worldwide to university students.</p>"), true);

    const futureSec = Math.floor(Date.now() / 1000) + 86400 * 5;
    const cfItems = await fetchCodeforces({
      fetchJSON: async () => ({
        result: [
          {
            id: 2100,
            name: "Codeforces Round 999 (Div. 3)",
            type: "ICPC",
            phase: "BEFORE",
            durationSeconds: 7200,
            startTimeSeconds: futureSec,
          },
        ],
      }),
    });
    assert.equal(cfItems.length, 1);
    assert.ok(cfItems[0]?.description?.includes("Typical languages"), "Codeforces description should say Typical languages");
    assert.equal(cfItems[0]?.description?.includes("Supported languages include"), false);

    const prevUser = process.env.CLIST_USERNAME;
    const prevKey = process.env.CLIST_API_KEY;
    process.env.CLIST_USERNAME = "demo";
    process.env.CLIST_API_KEY = "secret";
    try {
      const futureStart = new Date(Date.now() + 86400_000 * 3).toISOString().replace(/\.\d+Z$/, "");
      const futureEnd = new Date(Date.now() + 86400_000 * 3 + 5400_000).toISOString().replace(/\.\d+Z$/, "");
      const clistItems = await fetchClist({
        fetchJSON: async () => ({
          objects: [
            {
              id: 77,
              event: "Starters 266",
              host: "codechef.com",
              href: "https://www.codechef.comSTART266",
              start: futureStart,
              end: futureEnd,
              duration: 5400,
            },
          ],
        }),
      });
      assert.equal(clistItems.length, 1);
      assert.equal(clistItems[0]?.url, "https://www.codechef.com/START266");
    } finally {
      if (prevUser === undefined) delete process.env.CLIST_USERNAME;
      else process.env.CLIST_USERNAME = prevUser;
      if (prevKey === undefined) delete process.env.CLIST_API_KEY;
      else process.env.CLIST_API_KEY = prevKey;
    }

    await assert.rejects(
      () => fetchMlh({ fetchText: async () => `<div id="app" data-page='{"props":{}}'></div>` }),
      /props\.upcomingEvents not found/,
    );
    assert.equal(pakistanPlace("Hyderabad, India"), null);
    assert.equal(pakistanPlace("Sahiwal"), "Sahiwal");
  });

  it("T-B4.1 & T-B4.2: Pakistan curated expansion adds Ignite, NIC, HEC, NASCON, CodePK, and opendata.com.pk research items", () => {
    const items = getCurated();
    const expectedIds = [
      "ignite-national-fund",
      "nic-pakistan",
      "hec-indigenous-phd",
      "nascon-fast",
      "codepk-programming",
      "opendata-pk-psl",
      "opendata-pk-pslm",
      "opendata-pk-ecommerce",
      "opendata-pk-precon",
      "hec-us-pak-corridor",
      "hec-postdoc",
    ];

    for (const id of expectedIds) {
      const item = items.find((entry) => entry.external_id === id);
      assert.ok(item, `Missing curated item ${id}`);
      assert.equal(item.deadline_state, "check_source", `${id} must use check_source`);
      assert.equal(item.deadline, null, `${id} must not fabricate a deadline`);
      assert.equal(item.open_to_pakistan, "yes", `${id} must be open_to_pakistan=yes`);
      assert.ok(item.url.startsWith("https://"), `${id} must use https:// official URL`);
      const timing = opportunityTiming({
        category: item.category,
        source: item.source,
        is_free: item.is_free,
        reward: item.reward,
        deadline: item.deadline,
        starts_at: item.starts_at,
        ends_at: item.ends_at ?? null,
        posted_at: item.posted_at,
        deadline_state: item.deadline_state,
      });
      assert.notEqual(timing.status, "Open now", `${id} must never display Open now`);
    }

    assert.equal(
      dedupeCrossSource(items).length,
      items.length,
      "every curated entry must have a unique canonical URL so dedupeCrossSource never collapses distinct programmes",
    );

    const openDataItems = items.filter((entry) => entry.url.includes("opendata.com.pk"));
    assert.ok(openDataItems.length >= 3, "Expected at least 3 opendata.com.pk research datasets");
    for (const item of openDataItems) {
      assert.equal(item.category, "research", `opendata.com.pk entry ${item.external_id} must be research`);
    }
  });
});
