"use client";

import { useState } from "react";
import { AvatarArt } from "@/components/avatar-art";
import { resolvePreset } from "@/lib/avatars";
import { cn } from "@/lib/utils";

/**
 * A user's avatar: their photo if they have one (and it loads), otherwise the
 * preset illustration they picked, otherwise a stable default derived from `seed`.
 */
export function UserAvatar({
  seed,
  name,
  avatarUrl,
  preset,
  size = 36,
  className,
}: {
  /** Immutable unique user identifier (e.g. profile.id). Picks the default preset. */
  seed: string;
  name?: string | null;
  avatarUrl?: string | null;
  preset?: string | null;
  size?: number;
  className?: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showPhoto = Boolean(avatarUrl) && failedUrl !== avatarUrl;
  const label = name ? `${name}'s avatar` : "User avatar";

  return (
    <span
      style={{ width: size, height: size }}
      className={cn(
        "relative inline-grid shrink-0 place-items-center overflow-hidden rounded-full bg-surface-2",
        // Hairline inset ring follows the avatar's border radius so light photos and pale presets stay crisp without stray inner rings.
        "after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:ring-1 after:ring-inset after:ring-black/10 dark:after:ring-white/10",
        className,
      )}
    >
      {showPhoto && avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={avatarUrl}
          alt={label}
          width={size}
          height={size}
          className="size-full object-cover"
          referrerPolicy="no-referrer"
          decoding="async"
          onError={() => setFailedUrl(avatarUrl)}
        />
      ) : (
        <AvatarArt preset={resolvePreset(preset, seed)} title={label} className="size-full" />
      )}
    </span>
  );
}
