"use client";

import { useState } from "react";
import { CategoryIcon } from "@/components/category-icon";
import type { Opportunity } from "@/lib/types";
import { cn } from "@/lib/utils";

function extractOrigin(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  try {
    return new URL(rawUrl).origin;
  } catch {
    return null;
  }
}

function buildLogoApiUrl(params: { url?: string | null; org?: string | null; source?: string | null }): string {
  const q = new URLSearchParams();
  const origin = extractOrigin(params.url);
  if (origin) q.set("url", origin);
  if (params.org) q.set("org", params.org);
  if (params.source) q.set("source", params.source);
  return `/api/logo?${q.toString()}`;
}

/**
 * Returns a platform home URL when a listing is hosted on a separate platform
 * from the providing organization (e.g. Devpost hackathon, Remotive job, or a
 * Google/Meta/DeepLearning.AI specialization hosted on Coursera).
 */
function hostedPlatformUrl(opp: Pick<Opportunity, "source" | "url" | "organization">): { label: string; url: string } | null {
  const src = opp.source.toLowerCase();
  if (src === "devpost") return { label: "Devpost", url: "https://devpost.com" };
  if (src === "remotive") return { label: "Remotive", url: "https://remotive.com" };
  const origin = extractOrigin(opp.url)?.toLowerCase() ?? "";
  const org = (opp.organization ?? "").toLowerCase();
  if (origin.includes("coursera.org") && org && org !== "coursera") {
    return { label: "Coursera", url: "https://www.coursera.org" };
  }
  return null;
}

/**
 * An image that already failed before React hydrated never fires onError, which left a broken
 * image icon on the card. Check once on mount and report the failure ourselves.
 */
function failedBeforeHydration(onFail: () => void) {
  return (el: HTMLImageElement | null) => {
    if (el && el.complete && el.naturalWidth === 0) onFail();
  };
}

export function OpportunityLogo({
  opp,
  size = "md",
}: {
  opp: Pick<Opportunity, "source" | "url" | "organization" | "logo_url" | "category" | "title">;
  size?: "md" | "lg";
}) {
  const src = opp.source.toLowerCase();
  const hasDirectPhoto = Boolean(opp.logo_url) && (src === "devpost" || src === "remotive");

  const [directFailed, setDirectFailed] = useState<string | null>(null);
  const [resolvedFailed, setResolvedFailed] = useState<string | null>(null);
  const [badgeFailed, setBadgeFailed] = useState(false);

  const logoApiUrl = buildLogoApiUrl({ url: opp.url, org: opp.organization, source: opp.source });
  const hostedPlatform = hostedPlatformUrl(opp);
  const platformBadgeUrl = hostedPlatform ? buildLogoApiUrl({ url: hostedPlatform.url }) : null;

  const boxClass = size === "lg" ? "size-12 rounded-2xl" : "size-11 rounded-xl";
  const label = opp.organization ?? opp.source;

  const cornerBadge =
    platformBadgeUrl && !badgeFailed ? (
      <span
        title={`Hosted on ${hostedPlatform!.label}`}
        className="absolute -bottom-1 -right-1 grid size-[18px] place-items-center overflow-hidden rounded-md bg-white p-[2px] shadow-xs ring-1 ring-border"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={platformBadgeUrl}
          alt=""
          className="size-full object-contain"
          loading="lazy"
          onError={() => setBadgeFailed(true)}
          ref={failedBeforeHydration(() => setBadgeFailed(true))}
        />
      </span>
    ) : null;

  // 1. Official event/company image from the source API + real platform corner badge
  if (hasDirectPhoto && opp.logo_url && directFailed !== opp.logo_url) {
    return (
      <span className="relative shrink-0" title={label}>
        <span
          className={cn(
            "grid place-items-center overflow-hidden border border-border bg-white",
            src === "remotive" ? "p-1" : "",
            boxClass,
          )}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={opp.logo_url}
            alt=""
            className={cn("size-full", src === "remotive" ? "object-contain" : "object-cover")}
            loading="lazy"
            onError={() => setDirectFailed(opp.logo_url)}
            ref={failedBeforeHydration(() => setDirectFailed(opp.logo_url))}
          />
        </span>
        {cornerBadge}
      </span>
    );
  }

  // 2. Dynamically resolved official logo for the providing organization
  if (resolvedFailed !== logoApiUrl) {
    return (
      <span className="relative shrink-0" title={label}>
        <span
          className={cn(
            "grid place-items-center overflow-hidden border border-border bg-white p-1.5",
            boxClass,
          )}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={logoApiUrl}
            alt=""
            className="size-full object-contain"
            loading="lazy"
            onError={() => setResolvedFailed(logoApiUrl)}
            ref={failedBeforeHydration(() => setResolvedFailed(logoApiUrl))}
          />
        </span>
        {cornerBadge}
      </span>
    );
  }

  // 3. Minimal category fallback only if no official logo exists anywhere online
  return (
    <span
      title={label}
      aria-label={label}
      className={cn(
        "grid shrink-0 place-items-center border border-border bg-surface-2 text-fg-muted",
        boxClass,
      )}
    >
      <CategoryIcon category={opp.category} className={size === "lg" ? "size-5" : "size-[19px]"} weight="duotone" />
    </span>
  );
}
