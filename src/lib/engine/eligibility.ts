import { canonicalizeCountry, isEuCountry } from "./skills-graph";
import {
  EDUCATION_RANK,
  type EligibilityCheck,
  type EligibilityReport,
  type NormalizedOpportunityContext,
  type NormalizedUser,
} from "./types";

const GLOBAL_MARKERS = new Set(["worldwide", "global", "anywhere", "international", "all", "online"]);
const GERMAN_TEXT_RE = /\b(entwickler|ingenieur|m\/w\/d|w\/m\/d|vollzeit|teilzeit|werkstudent|praktikum|deutschkenntnisse|berufserfahrung)\b/i;

function countryMatches(targetRaw: string, userCountry: string | null, userCity: string | null): boolean {
  const target = canonicalizeCountry(targetRaw);
  if (!target) return false;
  if (GLOBAL_MARKERS.has(target)) return true;
  if (userCountry && (target === userCountry || target.includes(userCountry) || userCountry.includes(target))) return true;
  if (userCity && (target === userCity || target.includes(userCity))) return true;
  if (target === "european union" && isEuCountry(userCountry)) return true;
  return false;
}

function workAuthMatchesUser(workAuth: string, userCountry: string | null): "match" | "foreign" | "unknown" {
  if (!userCountry) return "unknown";
  const low = workAuth.toLowerCase();
  if (low.includes(userCountry)) return "match";

  const regions: Array<[RegExp, (c: string) => boolean]> = [
    [/\b(u\.?s\.?a?|united states|green card|us citizen|authorized to work in the us)\b/i, (c) => c === "united states"],
    [/\b(eu|european union|eea|schengen|germany|german|arbeitserlaubnis)\b/i, (c) => isEuCountry(c)],
    [/\b(uk|united kingdom|british|right to work in the uk)\b/i, (c) => c === "united kingdom"],
    [/\b(canada|canadian)\b/i, (c) => c === "canada"],
    [/\b(australia|australian)\b/i, (c) => c === "australia"],
    [/\b(india|indian)\b/i, (c) => c === "india"],
    [/\b(pakistan|pakistani)\b/i, (c) => c === "pakistan"],
  ];

  for (const [re, pred] of regions) {
    if (re.test(low)) {
      return pred(userCountry) ? "match" : "foreign";
    }
  }
  return "unknown";
}

function prettyEdu(level: string): string {
  return level.replace(/_/g, " ");
}

/**
 * LAYER 1 — STRICT ELIGIBILITY GATE
 * Runs BEFORE scoring. Evaluates 7 strict rule checks against the opportunity's structured JSON
 * and classifies the match as "eligible", "conditional", or "ineligible".
 */
export function evaluateEligibility(user: NormalizedUser, ctx: NormalizedOpportunityContext): EligibilityReport {
  const { opp, structured, nowMs } = ctx;
  const { eligibility: elig, requirements: req, classification: cls } = structured;

  const blockers: EligibilityCheck[] = [];
  const warnings: EligibilityCheck[] = [];
  const passed: EligibilityCheck[] = [];

  const push = (check: EligibilityCheck) => {
    if (check.verdict === "block") blockers.push(check);
    else if (check.verdict === "warn") warnings.push(check);
    else passed.push(check);
  };

  // -------------------------------------------------------------------------
  // Rule 1: Active Window (deadline / ends_at)
  // -------------------------------------------------------------------------
  const deadlineMs = opp.deadline ? Date.parse(opp.deadline) : NaN;
  const endsMs = opp.ends_at ? Date.parse(opp.ends_at) : NaN;
  if ((!Number.isNaN(deadlineMs) && deadlineMs < nowMs) || (!Number.isNaN(endsMs) && endsMs < nowMs)) {
    push({
      rule: "active_window",
      label: "Active deadline",
      verdict: "block",
      detail: "Deadline or event window has already passed",
    });
  } else {
    push({
      rule: "active_window",
      label: "Active deadline",
      verdict: "pass",
      detail: "Currently open for applications",
    });
  }

  // -------------------------------------------------------------------------
  // Rule 2: Country, Regional & Global Access
  // -------------------------------------------------------------------------
  const excludedHit = elig.excluded_countries.find((c) => countryMatches(c, user.country, user.city));
  if (excludedHit) {
    push({
      rule: "country_access",
      label: "Country eligibility",
      verdict: "block",
      detail: `Excludes applicants from ${user.country ?? excludedHit}`,
    });
  } else if (user.country === "pakistan" && (elig.open_to_pakistan === "no" || opp.open_to_pakistan === "no")) {
    push({
      rule: "country_access",
      label: "Regional eligibility",
      verdict: "block",
      detail: "Not open to applicants from this region",
    });
  } else if (user.country && elig.eligible_countries.length > 0) {
    const anyAllowed = elig.eligible_countries.some((c) => countryMatches(c, user.country, user.city));
    if (anyAllowed) {
      const isWorldwide = elig.eligible_countries.some((c) => GLOBAL_MARKERS.has(canonicalizeCountry(c)));
      const label = isWorldwide ? "Open worldwide" : `Open in ${user.country}`;
      push({ rule: "country_access", label: "Country eligibility", verdict: "pass", detail: label });
    } else if (elig.visa_sponsorship === "yes") {
      push({
        rule: "country_access",
        label: "Country eligibility",
        verdict: "warn",
        detail: `Focused on ${elig.eligible_countries.slice(0, 2).join(", ")} (visa sponsorship offered)`,
      });
    } else {
      push({
        rule: "country_access",
        label: "Country eligibility",
        verdict: "block",
        detail: `Restricted to ${elig.eligible_countries.slice(0, 3).join(", ")}`,
      });
    }
  } else if (user.country && elig.eligible_countries.length === 0) {
    // Unknown country/residency requirements must NOT be treated as "open globally" or confirmed eligible without explicit evidence.
    const locCountry = canonicalizeCountry(opp.location ?? "");
    const isExplicitWorldwide =
      GLOBAL_MARKERS.has(locCountry) ||
      (opp.tags ?? []).some((t) => GLOBAL_MARKERS.has(t.toLowerCase())) ||
      (user.country === "pakistan" && (elig.open_to_pakistan === "yes" || opp.open_to_pakistan === "yes"));

    if (isExplicitWorldwide) {
      const label =
        user.country === "pakistan" && (elig.open_to_pakistan === "yes" || opp.open_to_pakistan === "yes")
          ? "Open to applicants from Pakistan"
          : "Confirmed open worldwide";
      push({
        rule: "country_access",
        label: "Country eligibility",
        verdict: "pass",
        detail: label,
      });
    } else {
      push({
        rule: "country_access",
        label: "Country eligibility",
        verdict: "warn",
        detail: `Regional eligibility unverified for ${user.country} (check official source)`,
      });
    }
  } else if (!user.country) {
    push({
      rule: "country_access",
      label: "Country eligibility",
      verdict: "warn",
      detail: "Country not specified in profile — regional eligibility unverified",
    });
  }

  // -------------------------------------------------------------------------
  // Rule 3: Residency & Work Authorization
  // -------------------------------------------------------------------------
  if (elig.must_reside_in.length > 0) {
    if (!user.country) {
      push({
        rule: "residency_work_auth",
        label: "Residency",
        verdict: "warn",
        detail: `Must reside in ${elig.must_reside_in.slice(0, 2).join(", ")} (profile country not set)`,
      });
    } else {
      const residesMatch = elig.must_reside_in.some((p) => countryMatches(p, user.country, user.city));
      if (!residesMatch) {
        if (elig.visa_sponsorship === "yes") {
          push({
            rule: "residency_work_auth",
            label: "Residency",
            verdict: "warn",
            detail: `Relocation to ${elig.must_reside_in.slice(0, 2).join(", ")} required (visa supported)`,
          });
        } else {
          push({
            rule: "residency_work_auth",
            label: "Residency",
            verdict: "block",
            detail: `Must reside in ${elig.must_reside_in.slice(0, 2).join(", ")}`,
          });
        }
      } else {
        push({
          rule: "residency_work_auth",
          label: "Residency",
          verdict: "pass",
          detail: `Matches residency in ${user.city ?? user.country}`,
        });
      }
    }
  }

  if (elig.work_authorization_required) {
    const authStatus = workAuthMatchesUser(elig.work_authorization_required, user.country);
    if (authStatus === "foreign") {
      if (elig.visa_sponsorship === "no") {
        push({
          rule: "residency_work_auth",
          label: "Work authorization",
          verdict: "block",
          detail: `Requires ${elig.work_authorization_required} (no visa sponsorship)`,
        });
      } else if (elig.visa_sponsorship === "yes") {
        push({
          rule: "residency_work_auth",
          label: "Work authorization",
          verdict: "pass",
          detail: "Visa sponsorship available",
        });
      } else {
        push({
          rule: "residency_work_auth",
          label: "Work authorization",
          verdict: "warn",
          detail: `Requires ${elig.work_authorization_required}`,
        });
      }
    } else if (authStatus === "match") {
      push({
        rule: "residency_work_auth",
        label: "Work authorization",
        verdict: "pass",
        detail: "Work authorization matches your country",
      });
    } else {
      push({
        rule: "residency_work_auth",
        label: "Work authorization",
        verdict: "warn",
        detail: `Work authorization requirement unverified (${elig.work_authorization_required})`,
      });
    }
  }

  // -------------------------------------------------------------------------
  // Rule 4: Mandatory Language Gate
  // -------------------------------------------------------------------------
  let checkedLanguage = false;
  for (const lang of req.languages) {
    if (!lang.required) continue;
    const name = lang.language.toLowerCase().trim();
    if (!name) continue;
    checkedLanguage = true;
    if (!user.knownLanguages.has(name)) {
      const pretty = name.charAt(0).toUpperCase() + name.slice(1);
      if (lang.level === "basic") {
        push({
          rule: "required_language",
          label: "Language",
          verdict: "warn",
          detail: `Basic ${pretty} preferred/required`,
        });
      } else {
        push({
          rule: "required_language",
          label: "Language",
          verdict: "block",
          detail: `Requires ${pretty}${lang.level !== "unspecified" ? ` (${lang.level})` : ""}`,
        });
      }
    } else {
      push({
        rule: "required_language",
        label: "Language",
        verdict: "pass",
        detail: `Meets ${name} language requirement`,
      });
    }
  }
  // Safety net: explicit German-language job postings when language list was empty
  if (!checkedLanguage && !user.knownLanguages.has("german") && GERMAN_TEXT_RE.test(`${opp.title} ${structured.summary}`)) {
    push({
      rule: "required_language",
      label: "Language",
      verdict: "block",
      detail: "Listing is in German (German proficiency required)",
    });
  }

  // -------------------------------------------------------------------------
  // Rule 5: Student Enrollment & Audience Gate
  // -------------------------------------------------------------------------
  if (req.enrollment_required === true) {
    if (!user.isCurrentlyEnrolled) {
      push({
        rule: "enrollment_audience",
        label: "Student enrollment",
        verdict: "block",
        detail: "Requires current enrollment as a student",
      });
    } else {
      push({
        rule: "enrollment_audience",
        label: "Student enrollment",
        verdict: "pass",
        detail: "Matches student enrollment requirement",
      });
    }
  } else if (req.enrollment_required === false && user.userType === "student" && opp.category === "jobs") {
    if (cls.experience_level !== "intern" && cls.experience_level !== "entry" && cls.experience_level !== "beginner") {
      push({
        rule: "enrollment_audience",
        label: "Audience",
        verdict: "warn",
        detail: "Intended for graduates / full-time professionals",
      });
    }
  } else if (cls.audience === "student" && user.userType === "professional" && user.experienceYears >= 2) {
    push({
      rule: "enrollment_audience",
      label: "Audience",
      verdict: "warn",
      detail: "Primarily targeted at current students",
    });
  }

  // -------------------------------------------------------------------------
  // Rule 6: Hard Education Floor
  // -------------------------------------------------------------------------
  const reqEduRank = EDUCATION_RANK[req.education_level] ?? -1;
  if (reqEduRank > 0 && user.educationRank >= 0) {
    const gap = reqEduRank - user.educationRank;
    if (gap >= 2) {
      push({
        rule: "education_floor",
        label: "Education",
        verdict: "block",
        detail: `Requires ${prettyEdu(req.education_level)} degree`,
      });
    } else if (gap === 1) {
      // Allow final-year undergrads applying to bachelor-level roles as conditional (soft warn), not hard block.
      push({
        rule: "education_floor",
        label: "Education",
        verdict: "warn",
        detail: `Typically requires ${prettyEdu(req.education_level)} degree`,
      });
    } else {
      push({
        rule: "education_floor",
        label: "Education",
        verdict: "pass",
        detail: `Meets ${prettyEdu(req.education_level)} education requirement`,
      });
    }
  }

  // -------------------------------------------------------------------------
  // Rule 7: Hard Experience Floor
  // -------------------------------------------------------------------------
  const minExp = req.min_experience_years;
  const maxExp = req.max_experience_years;
  if (minExp !== null && minExp > 0) {
    const gap = minExp - user.experienceYears;
    if (gap >= 3) {
      push({
        rule: "experience_floor",
        label: "Experience",
        verdict: "block",
        detail: `Requires ${minExp}+ yrs experience (profile ~${user.experienceYears} yrs)`,
      });
    } else if (gap >= 1) {
      push({
        rule: "experience_floor",
        label: "Experience",
        verdict: "warn",
        detail: `Prefers ${minExp}+ yrs experience (stretch)`,
      });
    } else {
      push({
        rule: "experience_floor",
        label: "Experience",
        verdict: "pass",
        detail: `Meets ${minExp}+ yrs experience requirement`,
      });
    }
  } else if (
    (cls.experience_level === "senior" || cls.experience_level === "lead") &&
    user.userType === "student" &&
    user.experienceYears < 2
  ) {
    push({
      rule: "experience_floor",
      label: "Seniority",
      verdict: "block",
      detail: `${cls.experience_level === "lead" ? "Lead" : "Senior"} role requires prior industry experience`,
    });
  } else if (cls.experience_level === "mid" && user.userType === "student" && user.experienceYears < 1) {
    push({
      rule: "experience_floor",
      label: "Seniority",
      verdict: "warn",
      detail: "Mid-level role (stretch for students)",
    });
  }

  if (maxExp !== null && user.experienceYears - maxExp >= 2) {
    push({
      rule: "experience_floor",
      label: "Experience cap",
      verdict: "warn",
      detail: `Capped around ${maxExp} yrs experience`,
    });
  }

  // -------------------------------------------------------------------------
  // Verdict Summary
  // -------------------------------------------------------------------------
  if (blockers.length > 0) {
    return { status: "ineligible", scoreCap: 15, softPenalty: 0, blockers, warnings, passed };
  }
  if (warnings.length > 0) {
    return {
      status: "conditional",
      scoreCap: 78,
      softPenalty: Math.min(20, warnings.length * 8),
      blockers,
      warnings,
      passed,
    };
  }
  return { status: "eligible", scoreCap: 100, softPenalty: 0, blockers, warnings, passed };
}
