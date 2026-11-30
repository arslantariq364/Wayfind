/**
 * Decides whether a free-text location is in Pakistan. Source search endpoints are not
 * trusted for this (Devpost's search=Lahore returned an event at Arcadia High School, USA),
 * so every "Pakistan" listing must pass this check on its own location text.
 */

const CITIES: Record<string, string> = {
  karachi: "Karachi",
  lahore: "Lahore",
  islamabad: "Islamabad",
  rawalpindi: "Rawalpindi",
  peshawar: "Peshawar",
  quetta: "Quetta",
  multan: "Multan",
  faisalabad: "Faisalabad",
  hyderabad: "Hyderabad", // ambiguous with Hyderabad, India: only counted with a Pakistan signal
  sialkot: "Sialkot",
  gujranwala: "Gujranwala",
  abbottabad: "Abbottabad",
  sukkur: "Sukkur",
  bahawalpur: "Bahawalpur",
  sargodha: "Sargodha",
  mardan: "Mardan",
  swabi: "Swabi",
  topi: "Topi",
  haripur: "Haripur",
  taxila: "Taxila",
  wah: "Wah Cantt",
  jamshoro: "Jamshoro",
  gilgit: "Gilgit",
  muzaffarabad: "Muzaffarabad",
  sheikhupura: "Sheikhupura",
  chiniot: "Chiniot",
  attock: "Attock",
  mirpur: "Mirpur",
  sahiwal: "Sahiwal",
  okara: "Okara",
  gujrat: "Gujrat",
  bahawalnagar: "Bahawalnagar",
  "rahim yar khan": "Rahim Yar Khan",
  larkana: "Larkana",
  kohat: "Kohat",
  bannu: "Bannu",
  skardu: "Skardu",
  khuzdar: "Khuzdar",
};

/** Universities and institutes that appear as venues without a city name. */
const INSTITUTIONS: Array<[RegExp, string]> = [
  [/\bnust\b/i, "Islamabad"],
  [/\blums\b/i, "Lahore"],
  [/\bgiki\b|ghulam ishaq khan/i, "Topi"],
  [/\bned university\b|\bned\b(?= uet| university)/i, "Karachi"],
  [/\bnutech\b/i, "Islamabad"],
  [/\bfast[- ]nuces\b|\bnuces\b/i, "Pakistan"],
  [/\bcomsats\b/i, "Pakistan"],
  [/\biba karachi\b/i, "Karachi"],
  [/\bhabib university\b/i, "Karachi"],
  [/\bitu lahore\b|information technology university/i, "Lahore"],
  [/\bpieas\b/i, "Islamabad"],
  [/\bnastp\b/i, "Pakistan"],
  [/\bpucit\b|punjab university/i, "Lahore"],
];

const ESCAPE = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const CITY_RE = new RegExp(`\\b(${Object.keys(CITIES).map(ESCAPE).join("|")})\\b`, "i");
const PAKISTAN_RE = /\bpakistan\b|\bpk\b|\.pk\b/i;
const INDIA_RE = /\bindia\b|telangana|andhra|karnataka|maharashtra/i;

/** Returns the Pakistani city (or "Pakistan") for a location string, or null if it is not in Pakistan. */
export function pakistanPlace(...texts: Array<string | null | undefined>): string | null {
  const text = texts.filter(Boolean).join(" · ");
  if (!text) return null;
  if (INDIA_RE.test(text)) return null;
  const hasPk = PAKISTAN_RE.test(text);
  const city = text.match(CITY_RE)?.[1]?.toLowerCase();
  if (city === "hyderabad" && !hasPk) return null;
  if (city) return CITIES[city]!;
  for (const [re, place] of INSTITUTIONS) if (re.test(text)) return place;
  return hasPk ? "Pakistan" : null;
}

/** Tags every Pakistani listing carries so matching and filters can find them. */
export function pakistanTags(place: string): string[] {
  return place === "Pakistan" ? ["pakistan"] : ["pakistan", place.toLowerCase()];
}

/** Placeholder or junk titles organisers forget to delete (Devpost returned one literally named "test"). */
export function isJunkTitle(title: string | null | undefined): boolean {
  const t = (title ?? "").trim();
  return t.length < 4 || /^(test|testing|demo|sample|untitled|asdf|xyz)\b/i.test(t);
}
