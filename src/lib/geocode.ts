import "server-only";

/**
 * Venue-level geocoding for event locations.
 *
 * Free-text venues ("FAST NUCES, Islamabad Campus, AK Brohi Road") and city-only
 * locations with the venue in the title ("Lahore, Pakistan" + "GDG on Campus FAST
 * NUCES Lahore") are common, and a plain address search falls back to the city
 * centre. So we:
 *   1. find the city (known list, else the part before the country) and geocode
 *      its centre once, for biasing and for sanity-checking results;
 *   2. build venue queries from the location's leading parts plus recognised
 *      institutions (FAST, NUST, LUMS, ...) found in the location, title or
 *      organiser;
 *   3. search Photon (fuzzy OpenStreetMap search, good with place names) biased
 *      to the city, score each hit on name overlap, place type and distance, and
 *      take the best one inside the city;
 *   4. fall back to Nominatim on the full text, then to the city centre.
 */

export type GeoHit = { lat: number; lng: number; label: string; precision: "exact" | "approximate" };

const UA = "Wayfind/1.0 (student opportunity finder; https://opportunity-hub-taupe.vercel.app)";
const CITY_RADIUS_KM = 40;

// --------------------------------------------------------------------------
// Known places
// --------------------------------------------------------------------------
const CITIES = [
  "Lahore", "Karachi", "Islamabad", "Rawalpindi", "Peshawar", "Quetta", "Multan", "Faisalabad", "Hyderabad",
  "Sialkot", "Gujranwala", "Abbottabad", "Bahawalpur", "Sargodha", "Sukkur", "Mardan", "Topi", "Wah Cantt",
  "Jamshoro", "Taxila", "Gujrat", "Sahiwal", "Mirpur", "Muzaffarabad", "Gilgit", "Swat", "Dera Ismail Khan",
];

/** Institutions often written as acronyms; `q` is what OpenStreetMap search matches best. */
const INSTITUTIONS: Array<{ re: RegExp; q: string; alt?: string[] }> = [
  { re: /\b(fast|nuces)\b/i, q: "FAST NUCES", alt: ["National University of Computer and Emerging Sciences", "FAST University"] },
  { re: /\bnust\b|national university of sciences/i, q: "National University of Sciences and Technology" },
  { re: /\blums\b|lahore university of management/i, q: "Lahore University of Management Sciences" },
  { re: /\buet\b|university of engineering (and|&) technology/i, q: "University of Engineering and Technology" },
  { re: /\b(comsats|cui)\b/i, q: "COMSATS University" },
  { re: /\bgiki\b|ghulam ishaq khan/i, q: "Ghulam Ishaq Khan Institute" },
  { re: /\bpunjab university\b|university of the punjab|\bpucit\b/i, q: "University of the Punjab" },
  { re: /\bgcu\b|government college university/i, q: "Government College University" },
  { re: /\bitu\b|information technology university/i, q: "Information Technology University" },
  { re: /\biba\b|institute of business administration/i, q: "Institute of Business Administration" },
  { re: /\bned\b/i, q: "NED University of Engineering and Technology" },
  { re: /\bumt\b|university of management and technology/i, q: "University of Management and Technology" },
  { re: /\bucp\b|university of central punjab/i, q: "University of Central Punjab" },
  { re: /\bqau\b|quaid-?i-?azam university/i, q: "Quaid-i-Azam University" },
  { re: /\bpieas\b/i, q: "Pakistan Institute of Engineering and Applied Sciences" },
  { re: /\bair university\b/i, q: "Air University" },
  { re: /\bbahria\b/i, q: "Bahria University" },
  { re: /\bhabib university\b/i, q: "Habib University" },
  { re: /\bszabist\b/i, q: "SZABIST" },
  { re: /\bnuml\b/i, q: "National University of Modern Languages" },
  { re: /\biiui\b|international islamic university/i, q: "International Islamic University" },
  { re: /\bbzu\b|bahauddin zakariya/i, q: "Bahauddin Zakariya University" },
  { re: /\buol\b|university of lahore/i, q: "The University of Lahore" },
  { re: /\briphah\b/i, q: "Riphah International University" },
  { re: /\bfccu?\b|forman christian/i, q: "Forman Christian College" },
  { re: /\blcwu\b|lahore college for women/i, q: "Lahore College for Women University" },
  { re: /\bmuet\b|mehran university/i, q: "Mehran University of Engineering and Technology" },
  { re: /\buaf\b|university of agriculture,? faisalabad/i, q: "University of Agriculture Faisalabad" },
  { re: /\bnutech\b/i, q: "National University of Technology" },
  { re: /\bnastp\b/i, q: "National Aerospace Science and Technology Park" },
  { re: /\bssuet\b|sir syed university/i, q: "Sir Syed University of Engineering and Technology" },
  { re: /\buniversity of peshawar\b/i, q: "University of Peshawar" },
];

const STOP = new Set(["the", "of", "and", "campus", "road", "street", "main", "block", "sector", "pakistan", "near", "hall", "room"]);
const GOOD_TYPES = new Set([
  "university", "college", "school", "conference_centre", "events_venue", "community_centre", "library",
  "arts_centre", "exhibition_centre", "coworking_space", "research_institute", "theatre", "hotel",
]);

// --------------------------------------------------------------------------
// Helpers
// --------------------------------------------------------------------------
const cache = new Map<string, GeoHit | null>();
let lastNominatim = 0;

function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

function tokens(s: string, drop: Set<string> = new Set()) {
  return new Set(
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 3 && !STOP.has(t) && !drop.has(t)),
  );
}

export function cleanParts(raw: string): string[] {
  return raw
    .replace(/\s+/g, " ")
    .replace(/\s+[-–—|@·]\s+/g, ", ")
    .split(/\s*,\s*/)
    .map((p) => p.trim())
    .filter(Boolean);
}

async function nominatim(q: string) {
  const wait = lastNominatim + 1100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastNominatim = Date.now();
  const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(q)}`, {
    headers: { "User-Agent": UA, "Accept-Language": "en" },
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  if (!res?.ok) return null;
  const rows = (await res.json().catch(() => [])) as Array<{ lat: string; lon: string; display_name: string }>;
  return rows[0] ? { lat: Number(rows[0].lat), lng: Number(rows[0].lon), label: rows[0].display_name } : null;
}

type PhotonFeature = {
  geometry: { coordinates: [number, number] };
  properties: { name?: string; osm_key?: string; osm_value?: string; street?: string; city?: string; state?: string; country?: string };
};

async function photon(q: string, bias?: { lat: number; lng: number }): Promise<PhotonFeature[]> {
  const params = new URLSearchParams({ q, limit: "8", lang: "en" });
  if (bias) {
    params.set("lat", String(bias.lat));
    params.set("lon", String(bias.lng));
  }
  const res = await fetch(`https://photon.komoot.io/api/?${params}`, {
    headers: { "User-Agent": UA },
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  if (!res?.ok) return [];
  const data = (await res.json().catch(() => null)) as { features?: PhotonFeature[] } | null;
  return data?.features ?? [];
}

async function cityCentre(city: string, country: string | null) {
  const key = `city:${city}|${country ?? ""}`.toLowerCase();
  if (cache.has(key)) return cache.get(key) ?? null;
  const q = country ? `${city}, ${country}` : city;
  let hit = await nominatim(q);
  if (!hit) {
    const want = city.toLowerCase();
    const places = (await photon(q)).filter((x) => x.properties.osm_key === "place" && (x.properties.name ?? "").toLowerCase() === want);
    const rank = (v?: string) => ["city", "town", "municipality", "village"].indexOf(v ?? "") >>> 0; // unknown types sort last
    const f = places.sort((a, b) => rank(a.properties.osm_value) - rank(b.properties.osm_value))[0];
    if (f) hit = { lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0], label: [f.properties.name, f.properties.country].filter(Boolean).join(", ") };
  }
  if (!hit) return null; // don't remember a network failure
  const value = { ...hit, precision: "approximate" as const };
  cache.set(key, value);
  return value;
}

function findCity(parts: string[], all: string): { city: string | null; country: string | null; known: boolean } {
  const known = CITIES.find((c) => new RegExp(`\\b${c}\\b`, "i").test(all));
  const country = parts.length > 1 ? parts[parts.length - 1] : null;
  if (known) return { city: known, country: country && !new RegExp(known, "i").test(country) ? country : "Pakistan", known: true };
  if (parts.length >= 2) return { city: parts[parts.length - 2], country, known: false };
  return { city: parts[0] ?? null, country: null, known: false };
}

// --------------------------------------------------------------------------
// Main
// --------------------------------------------------------------------------
export async function geocodeVenue(location: string, hint = ""): Promise<GeoHit | null> {
  const key = `${location}||${hint}`.toLowerCase();
  if (cache.has(key)) return cache.get(key) ?? null;

  const parts = cleanParts(location);
  const all = `${location} ${hint}`;
  const found = findCity(parts, all);
  let { city, country } = found;
  let centre = city ? await cityCentre(city, country) : null;
  if (!centre && !found.known && parts.length >= 2) {
    // "Stan HQ - Toronto": the last part is the city, not a country.
    city = parts[parts.length - 1];
    country = null;
    centre = await cityCentre(city, null);
  }
  const cityWords = new Set([...(city ? tokens(city) : []), ...(country ? tokens(country) : [])]);

  // Venue queries, most specific first.
  const venueQueries: Array<{ q: string; institution: boolean }> = [];
  const institution = INSTITUTIONS.find((i) => i.re.test(location)) ?? INSTITUTIONS.find((i) => i.re.test(hint));
  if (institution) {
    for (const name of [institution.q, ...(institution.alt ?? [])]) venueQueries.push({ q: `${name} ${city ?? ""}`.trim(), institution: true });
  }
  const leading = parts.filter((p) => !(city && new RegExp(`^${city}$`, "i").test(p)) && !(country && p === country));
  if (leading.length) venueQueries.push({ q: `${leading.slice(0, 2).join(" ")} ${city ?? ""}`.trim(), institution: false });
  if (leading.length > 2) venueQueries.push({ q: `${leading[0]} ${city ?? ""}`.trim(), institution: false });

  let best: { hit: GeoHit; score: number } | null = null;
  for (const vq of venueQueries) {
    const qTokens = tokens(vq.q, cityWords);
    // One meaningful word ("Stan HQ") matches too many unrelated places; trust it only for known institutions.
    if (!vq.institution && qTokens.size < 2) continue;
    const features = await photon(vq.q, centre ?? undefined);
    for (const f of features) {
      const [lng, lat] = f.geometry.coordinates;
      const p = f.properties;
      if (centre && km(centre, { lat, lng }) > CITY_RADIUS_KM) continue;
      const nameTokens = tokens(`${p.name ?? ""} ${p.street ?? ""}`);
      const overlap = qTokens.size ? [...qTokens].filter((t) => nameTokens.has(t)).length / qTokens.size : 0;
      let score = overlap;
      if (GOOD_TYPES.has(p.osm_value ?? "") || p.osm_key === "building") score += 0.3;
      if (p.osm_value === "hostel" || p.osm_value === "dormitory" || p.osm_key === "highway" || p.osm_key === "place") score -= 0.8;
      // Recognised institution: a university/college in the right city is enough even if
      // OpenStreetMap stores its name in Urdu or in a long official form.
      if (vq.institution && /university|college/.test(p.osm_value ?? "")) score = Math.max(score, 0.6 + overlap * 0.3);
      if (score >= 0.5 && (!best || score > best.score)) {
        const label = [p.name, p.street, p.city ?? city, p.country].filter(Boolean).join(", ");
        best = { hit: { lat, lng, label, precision: "exact" }, score };
      }
    }
    if (best && best.score >= 0.8) break;
  }

  let result: GeoHit | null = best?.hit ?? null;
  if (!result && parts.length > 2) {
    const n = await nominatim(parts.join(", "));
    if (n && (!centre || km(centre, n) <= CITY_RADIUS_KM)) result = { ...n, precision: "exact" };
  }
  if (!result && centre) {
    // No venue match: a street in the address still beats the city centre.
    const street = parts.find((p) => /\b(road|rd|street|st|avenue|ave|boulevard|blvd|lane|highway|chowk|bazaar|mall)\b/i.test(p));
    if (street) {
      const sTokens = tokens(street.replace(/^\d+[a-z]?\s+/i, ""), cityWords);
      const hit = (await photon(`${street} ${city ?? ""}`.trim(), centre)).find((f) => {
        const [lng, lat] = f.geometry.coordinates;
        const nameTokens = tokens(f.properties.name ?? "");
        const overlap = sTokens.size ? [...sTokens].filter((t) => nameTokens.has(t)).length / sTokens.size : 0;
        return km(centre!, { lat, lng }) <= CITY_RADIUS_KM && overlap >= 0.5;
      });
      if (hit) {
        const [lng, lat] = hit.geometry.coordinates;
        result = { lat, lng, label: [hit.properties.name, city, hit.properties.country].filter(Boolean).join(", "), precision: "approximate" };
      }
    }
  }
  if (!result && centre) result = centre;
  if (!result) {
    const n = await nominatim(parts.join(", "));
    if (n) result = { ...n, precision: "approximate" };
  }

  cache.set(key, result);
  if (cache.size > 3000) cache.delete(cache.keys().next().value as string);
  return result;
}
