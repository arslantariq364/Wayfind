import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { evaluateEligibility } from "../src/lib/engine/eligibility";
import type { NormalizedOpportunityContext, NormalizedUser } from "../src/lib/engine/types";
import type { StructuredOpportunityDescription } from "../src/lib/opportunity-schema";

function makeUser(overrides: Partial<NormalizedUser> = {}): NormalizedUser {
  return {
    userType: "student",
    isCurrentlyEnrolled: true,
    experienceYears: 1,
    internshipCount: 1,
    seniority: "intern",
    educationLevel: "bachelors",
    educationRank: 3,
    educationFields: new Set(["computer science"]),
    hasTechEducation: true,
    country: "pakistan",
    city: "lahore",
    placeTokens: ["pakistan", "lahore"],
    openToRemote: true,
    knownLanguages: new Set(["english", "urdu"]),
    exactSkills: new Set(["python", "typescript"]),
    expandedSkills: new Set(["python", "typescript", "javascript", "react"]),
    domains: new Set(["web development"]),
    goalTokens: new Set(["internship"]),
    gapSkills: new Set(),
    gapDomains: new Set(),
    learningInterests: new Set(),
    preferredCategories: new Set(["internships", "jobs"]),
    ...overrides,
  };
}

function makeContext(
  eligibilityOverrides: Partial<StructuredOpportunityDescription["eligibility"]> = {},
  oppOverrides: Partial<NormalizedOpportunityContext["opp"]> = {},
): NormalizedOpportunityContext {
  const structured: StructuredOpportunityDescription = {
    schema_version: 1,
    enrichment_source: "gemini",
    enriched_at: "2026-11-28T00:00:00Z",
    summary: "Software engineering role",
    highlights: ["Remote work"],
    classification: {
      audience: "student",
      experience_level: "intern",
      employment_type: "internship",
      work_mode: "remote",
      domains: ["software_engineering"],
    },
    eligibility: {
      eligible_countries: [],
      excluded_countries: [],
      open_to_pakistan: "unknown",
      must_reside_in: [],
      visa_sponsorship: "no",
      work_authorization_required: null,
      min_age: null,
      max_age: null,
      min_gpa: null,
      team_size: null,
      rules: [],
      ...eligibilityOverrides,
    },
    requirements: {
      education_level: "bachelors",
      education_fields: ["computer science"],
      enrollment_required: null,
      min_experience_years: null,
      max_experience_years: null,
      required_skills: ["typescript"],
      preferred_skills: [],
      languages: [],
      other_requirements: [],
    },
    compensation: {
      is_paid: true,
      funding_type: "salary",
      amount_text: "$1000/mo",
      is_free_to_apply: true,
      perks: [],
    },
    deliverables_or_tasks: [],
  };

  return {
    opp: {
      id: "opp-test",
      category: "internships",
      title: "Full Stack Intern",
      organization: "TechCorp",
      tags: ["typescript"],
      location: "Remote",
      is_remote: true,
      posted_at: null,
      starts_at: null,
      ends_at: null,
      deadline: "2027-01-01T00:00:00Z",
      open_to_pakistan: "unknown",
      ...oppOverrides,
    },
    structured,
    nowMs: Date.parse("2026-11-28T00:00:00Z"),
  };
}

describe("Eligibility Safety: unknown country & residency requirements", () => {
  it("unknown country requirements must NOT be treated as open globally or confirmed eligible", () => {
    // Both eligible_countries is empty and open_to_pakistan is unknown, with no explicit worldwide marker
    const user = makeUser({ country: "pakistan" });
    const ctx = makeContext(
      { eligible_countries: [], open_to_pakistan: "unknown" },
      { location: "Remote" },
    );

    const report = evaluateEligibility(user, ctx);

    assert.equal(report.status, "conditional", "Status must be conditional when country access is unknown");
    assert.ok(report.scoreCap <= 78, "Score cap must be constrained (<= 78)");
    const warn = report.warnings.find((w) => w.rule === "country_access");
    assert.ok(warn, "Must produce a country_access warning");
    assert.ok(warn?.detail.includes("unverified"), "Detail must clearly state eligibility is unverified");
  });

  it("explicit Pakistan eligibility produces confirmed pass", () => {
    const user = makeUser({ country: "pakistan" });
    const ctx = makeContext(
      { eligible_countries: [], open_to_pakistan: "yes" },
      { location: "Remote", open_to_pakistan: "yes" },
    );

    const report = evaluateEligibility(user, ctx);
    assert.equal(report.status, "eligible");
    const pass = report.passed.find((p) => p.rule === "country_access");
    assert.ok(pass);
    assert.ok(pass?.detail.includes("Pakistan"));
  });

  it("explicit open_to_pakistan = no blocks Pakistani applicants immediately", () => {
    const user = makeUser({ country: "pakistan" });
    const ctx = makeContext(
      { eligible_countries: [], open_to_pakistan: "no" },
      { location: "Remote" },
    );

    const report = evaluateEligibility(user, ctx);
    assert.equal(report.status, "ineligible");
    const blocker = report.blockers.find((b) => b.rule === "country_access");
    assert.ok(blocker);
    assert.ok(blocker?.detail.includes("Not open to applicants from this region"));
  });

  it("other country case (Germany) with unverified eligibility receives conditional status", () => {
    const user = makeUser({ country: "germany", city: "berlin" });
    const ctx = makeContext(
      { eligible_countries: [], open_to_pakistan: "unknown" },
      { location: "Remote" },
    );

    const report = evaluateEligibility(user, ctx);
    assert.equal(report.status, "conditional");
    const warn = report.warnings.find((w) => w.rule === "country_access");
    assert.ok(warn);
    assert.ok(warn?.detail.includes("germany"));
  });

  it("other country case (USA) with explicit eligible_countries matches and passes", () => {
    const user = makeUser({ country: "united states", city: "san francisco" });
    const ctx = makeContext(
      { eligible_countries: ["United States", "Canada"] },
      { location: "San Francisco, CA" },
    );

    const report = evaluateEligibility(user, ctx);
    assert.equal(report.status, "eligible");
    const pass = report.passed.find((p) => p.rule === "country_access");
    assert.ok(pass);
    assert.ok(pass?.detail.includes("united states"));
  });

  it("unspecified profile country produces unverified warning", () => {
    const user = makeUser({ country: null, city: null });
    const ctx = makeContext({ eligible_countries: [] }, { location: "Remote" });

    const report = evaluateEligibility(user, ctx);
    assert.equal(report.status, "conditional");
    const warn = report.warnings.find((w) => w.rule === "country_access");
    assert.ok(warn);
    assert.ok(warn?.detail.includes("not specified"));
  });

  it("foreign residency requirement without visa sponsorship blocks applicant", () => {
    const user = makeUser({ country: "pakistan" });
    const ctx = makeContext({
      must_reside_in: ["United States"],
      visa_sponsorship: "no",
    });

    const report = evaluateEligibility(user, ctx);
    assert.equal(report.status, "ineligible");
    const blocker = report.blockers.find((b) => b.rule === "residency_work_auth");
    assert.ok(blocker);
    assert.ok(blocker?.detail.includes("Must reside in United States"));
  });

  it("foreign work authorization requirement without visa sponsorship blocks applicant", () => {
    const user = makeUser({ country: "pakistan" });
    const ctx = makeContext({
      work_authorization_required: "US Citizen or Green Card",
      visa_sponsorship: "no",
    });

    const report = evaluateEligibility(user, ctx);
    assert.equal(report.status, "ineligible");
    const blocker = report.blockers.find((b) => b.rule === "residency_work_auth");
    assert.ok(blocker);
    assert.ok(blocker?.detail.includes("Requires"));
  });
});
