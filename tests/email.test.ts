import assert from "node:assert/strict";
import { test } from "node:test";
import { unsubscribeToken, unsubscribeUrl, verifyUnsubscribeToken } from "../src/lib/email/mailer";
import { daysLeft, digestEmail, reminderEmail } from "../src/lib/email/templates";

// Read when a token is made, so setting it here (after imports) is enough.
process.env.CRON_SECRET = "test-secret";

const NOW = Date.parse("2026-11-30T09:00:00Z");

test("unsubscribe tokens verify only for the same user", () => {
  const a = "6f1c2b9e-1111-4c3a-9a0b-0123456789ab";
  const b = "6f1c2b9e-2222-4c3a-9a0b-0123456789ab";
  const t = unsubscribeToken(a);
  assert.equal(verifyUnsubscribeToken(a, t), true);
  assert.equal(verifyUnsubscribeToken(b, t), false);
  assert.equal(verifyUnsubscribeToken(a, t.slice(0, -1) + (t.endsWith("A") ? "B" : "A")), false);
  assert.equal(verifyUnsubscribeToken(a, "short"), false);
  assert.match(unsubscribeUrl(a), /\/api\/email\/unsubscribe\?u=.+&t=.+/);
});

test("digest email escapes listing text and counts extras", () => {
  const items = [
    { title: "<script>alert(1)</script> Hackathon", organization: "MLH & Friends", category: "hackathons", url: "https://example.com/h?a=1&b=2", deadline: "2026-12-10T00:00:00Z", score: 91, reason: "Matches 4/4 skills" },
    { title: "ML Intern", organization: "Lab", category: "internships", url: "https://example.com/i", deadline: null, score: 84, reason: null },
  ];
  const m = digestEmail({ name: "Hira Qureshi", items, total: 5, unsubscribe: "https://x.test/u", now: NOW });
  assert.equal(m.subject, "5 new opportunities match your profile");
  assert.ok(!m.html.includes("<script>"));
  assert.ok(m.html.includes("&lt;script&gt;"));
  assert.ok(m.html.includes("MLH &amp; Friends"));
  assert.ok(m.html.includes("Hi Hira"));
  assert.ok(m.html.includes("+ 3 more on your dashboard"));
  assert.ok(m.text.includes("91% <script>alert(1)</script> Hackathon"));
  assert.ok(m.text.includes("Unsubscribe: https://x.test/u"));
});

test("single-match digest uses the listing in the subject", () => {
  const m = digestEmail({ name: null, items: [{ title: "GSoC 2027", url: "https://g.co", score: 88 }], total: 1, unsubscribe: "u", now: NOW });
  assert.equal(m.subject, "New match for you: GSoC 2027");
  assert.ok(m.html.includes("Here is a new listing"));
});

test("reminder email says how many days are left", () => {
  assert.equal(daysLeft("2026-12-02T09:00:00Z", NOW), 2);
  const one = reminderEmail({ name: "Ali", items: [{ title: "Erasmus Mundus", url: "https://e.eu", deadline: "2026-12-01T08:00:00Z" }], unsubscribe: "u", now: NOW });
  assert.equal(one.subject, "Closes tomorrow: Erasmus Mundus");
  assert.ok(one.html.includes('href="https://e.eu"'));
  const many = reminderEmail({
    name: "Ali",
    items: [
      { title: "A", url: "https://a", deadline: "2026-12-01T08:00:00Z" },
      { title: "B", url: "https://b", deadline: "2026-12-03T08:00:00Z" },
    ],
    unsubscribe: "u",
    now: NOW,
  });
  assert.equal(many.subject, "2 saved opportunities close soon");
  assert.ok(many.html.includes("Closes in 3 days"));
});
