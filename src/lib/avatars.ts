/**
 * Built-in avatar characters. Shared by server and client code.
 * Artwork lives in src/components/avatar-art.tsx, keyed by these ids.
 */
export const AVATAR_PRESETS = [
  { id: "ava", label: "Ava" },
  { id: "marcus", label: "Marcus" },
  { id: "leila", label: "Leila" },
  { id: "kenji", label: "Kenji" },
  { id: "sofia", label: "Sofia" },
  { id: "noah", label: "Noah" },
  { id: "amara", label: "Amara" },
  { id: "elias", label: "Elias" },
] as const;

export type AvatarPresetId = (typeof AVATAR_PRESETS)[number]["id"];

export const AVATAR_PRESET_IDS = AVATAR_PRESETS.map((p) => p.id) as [AvatarPresetId, ...AvatarPresetId[]];

/** First-generation (abstract) preset ids, mapped so saved choices keep working. */
const LEGACY_PRESETS: Record<string, AvatarPresetId> = {
  summit: "ava",
  "north-star": "marcus",
  compass: "leila",
  orbit: "kenji",
  bloom: "sofia",
  tide: "noah",
  prism: "amara",
  horizon: "elias",
};

export function isAvatarPreset(value: unknown): value is AvatarPresetId {
  return typeof value === "string" && AVATAR_PRESETS.some((p) => p.id === value);
}

/** Stable default for users who never picked one: same user, same avatar, everywhere. */
export function defaultPresetFor(seed: string): AvatarPresetId {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return AVATAR_PRESETS[(h >>> 0) % AVATAR_PRESETS.length]!.id;
}

export function resolvePreset(preset: string | null | undefined, seed: string): AvatarPresetId {
  if (isAvatarPreset(preset)) return preset;
  if (preset && LEGACY_PRESETS[preset]) return LEGACY_PRESETS[preset];
  return defaultPresetFor(seed || "wayfind");
}

/** Uploaded photos live in this public bucket under `<user id>/`. */
export const AVATAR_BUCKET = "avatars";
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
