import { canonicalizeCountry } from "../skills-graph";
import type { LayerScore, NormalizedOpportunityContext, NormalizedUser } from "../types";

const round1 = (v: number) => Math.round(v * 10) / 10;

const GLOBAL_LOC_RE = /\b(worldwide|anywhere|global|online|virtual|international|multiple)\b/i;

/**
 * LAYER 5 — GEOGRAPHY, WORK MODE & ACCESSIBILITY
 * Category-aware location scoring: 0 weight for online courses/contests, 100% for eligible Remote jobs/internships,
 * and local city priority for in-person community events.
 */
export function scoreGeographyLayer(
  user: NormalizedUser,
  ctx: NormalizedOpportunityContext,
  maxWeight: number,
): LayerScore {
  // Categories where location is irrelevant once Layer 1 eligibility passes (e.g. online courses & contests).
  if (maxWeight <= 0) {
    return { earned: 0, max: 0, ratio: 1, note: null };
  }

  const { opp, structured } = ctx;
  const elig = structured.eligibility;
  const mode = structured.classification.work_mode;
  const locLow = (opp.location ?? "").toLowerCase();

  const cityHit = !!user.city && (locLow.includes(user.city) || elig.must_reside_in.some((p) => p.toLowerCase().includes(user.city!)));
  const countryHit =
    !!user.country &&
    (locLow.includes(user.country) ||
      elig.eligible_countries.some((c) => canonicalizeCountry(c) === user.country) ||
      (user.country === "pakistan" && elig.open_to_pakistan === "yes"));
  const isRemoteOrOnline = opp.is_remote || mode === "remote" || mode === "online" || /\b(remote|online|virtual)\b/i.test(locLow);
  const isGlobal =
    GLOBAL_LOC_RE.test(locLow) ||
    elig.eligible_countries.some((c) => canonicalizeCountry(c) === "worldwide");

  // Remote-friendly roles/programs (jobs, internships, hackathons, research):
  // If remote/online and user is open to remote, location fit is a full 100% (1.0).
  if (
    opp.category === "jobs" ||
    opp.category === "internships" ||
    opp.category === "hackathons" ||
    opp.category === "research"
  ) {
    let ratio = 0.5;
    let note: string | null = null;

    if (isRemoteOrOnline && user.openToRemote) {
      ratio = 1.0;
      note =
        opp.category === "hackathons"
          ? "Online hackathon"
          : cityHit
            ? `${opp.location ?? user.city} · Remote`
            : "Remote friendly";
    } else if (cityHit) {
      ratio = 1.0;
      note = opp.location ? `Located in ${opp.location}` : `Near ${user.city}`;
    } else if (countryHit) {
      ratio = 0.9;
      note = user.country ? `Open in ${user.country}` : "Eligible in your country";
    } else if (elig.visa_sponsorship === "yes") {
      ratio = 0.85;
      note = "Visa sponsorship available";
    } else if (isGlobal) {
      ratio = 0.85;
      note = "Open worldwide";
    } else if (isRemoteOrOnline) {
      ratio = 0.5;
      note = "Remote role";
    } else if (locLow && user.country) {
      ratio = 0.15;
    }

    return {
      earned: round1(ratio * maxWeight),
      max: maxWeight,
      ratio: round1(ratio * 100) / 100,
      note,
    };
  }

  // Scholarships: focus on country/worldwide eligibility access.
  if (opp.category === "scholarships") {
    let ratio = 0.65;
    let note: string | null = null;
    if (cityHit || countryHit) {
      ratio = 1.0;
      note = user.country ? `Open in ${user.country}` : "Eligible in your country";
    } else if (isGlobal || isRemoteOrOnline) {
      ratio = 0.9;
      note = "Open worldwide";
    }
    return {
      earned: round1(ratio * maxWeight),
      max: maxWeight,
      ratio: round1(ratio * 100) / 100,
      note,
    };
  }

  // Events: prioritize the user's own city first, then nationwide/online events, then other cities in the same country.
  const OTHER_PK_CITIES = ["lahore", "karachi", "islamabad", "rawalpindi", "peshawar", "faisalabad", "multan", "quetta", "hyderabad", "topi"];
  const mentionsDifferentCity =
    !cityHit &&
    Boolean(user.city) &&
    OTHER_PK_CITIES.some((c) => c !== user.city && locLow.includes(c));

  let ratio = 0.45;
  let note: string | null = null;
  if (cityHit) {
    ratio = 1.0;
    note = opp.location ? `In ${opp.location}` : `Near ${user.city}`;
  } else if (countryHit && !mentionsDifferentCity) {
    ratio = 0.88;
    note = user.country ? `Open across ${user.country}` : "In your country";
  } else if (isRemoteOrOnline && user.openToRemote) {
    ratio = 0.82;
    note = "Online event";
  } else if (countryHit && mentionsDifferentCity) {
    ratio = 0.64;
    note = opp.location ? `In ${opp.location}` : "In another city";
  } else if (isGlobal) {
    ratio = 0.78;
    note = "Open worldwide";
  } else if (locLow && user.country) {
    ratio = 0.15;
  }

  return {
    earned: round1(ratio * maxWeight),
    max: maxWeight,
    ratio: round1(ratio * 100) / 100,
    note,
  };
}
