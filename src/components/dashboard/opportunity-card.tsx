"use client";

import {
  ArrowsClockwise,
  ArrowSquareOut,
  BookmarkSimple,
  CalendarDots,
  ChatCircleDots,
  CheckCircle,
  Clock,
  Info,
  Infinity as InfinityIcon,
  MapPin,
  Prohibit,
  Repeat,
  ShieldCheck,
  WarningCircle,
  type Icon,
} from "@phosphor-icons/react";
import { motion } from "motion/react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { CategoryArt } from "@/components/category-art";
import { CategoryIcon } from "@/components/category-icon";
import { Badge } from "@/components/ui/badge";
import { ScoreRing } from "@/components/ui/score-ring";
import { CATEGORY_META } from "@/lib/categories";
import { emitSavedSync, onSavedSync } from "@/lib/client-events";
import {
  cardPoints,
  displayCategory,
  formatCheckedAgo,
  isRestrictedRegion,
  opportunityTiming,
  sourceLabel,
  workModeLabel,
  type DateTile,
  type StatusTone,
  type TileIcon,
} from "@/lib/opportunity-facts";
import type { MatchEvaluation } from "@/lib/matching";
import { createClient } from "@/lib/supabase/client";
import type { Opportunity } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useChatbot } from "./chatbot-provider";
import { CardQuickActions } from "./card-quick-actions";
import { InsightSheet } from "./insight-sheet";
import { OpportunityLogo } from "./opportunity-logo";

// Loaded only when someone opens a map, so Leaflet never weighs down listing pages.
const LocationMapDialog = dynamic(() => import("./location-map-dialog").then((m) => m.LocationMapDialog), { ssr: false });

const NOT_A_PLACE = /^(online|remote|virtual|worldwide|anywhere|global|tba|tbd|hybrid)$/i;

export type CardOpportunity = Opportunity & { score?: number; reasons?: string[]; evaluation?: MatchEvaluation };

const WARN_INK = "text-[color-mix(in_oklch,var(--warn),var(--fg)_35%)]";

const STATUS: Record<StatusTone, { pill: string; countdown: string }> = {
  live: { pill: "bg-accent text-accent-fg", countdown: "text-accent-ink" },
  open: { pill: "bg-accent-soft text-accent-ink", countdown: "text-accent-ink" },
  soon: { pill: `bg-warn/12 ${WARN_INK}`, countdown: WARN_INK },
  closing: { pill: `bg-warn/12 ${WARN_INK}`, countdown: WARN_INK },
  upcoming: { pill: "bg-surface-2 text-fg-muted", countdown: "text-fg-muted" },
  neutral: { pill: "bg-surface-2 text-fg-muted", countdown: "text-fg-muted" },
  ended: { pill: "bg-danger/10 text-danger", countdown: "text-danger" },
};

const TILE_ICON: Record<TileIcon, Icon> = {
  anytime: Clock,
  open: InfinityIcon,
  rolling: ArrowsClockwise,
  yearly: Repeat,
  tba: CalendarDots,
};

function CalendarTile({ tile }: { tile: DateTile }) {
  const I = tile.kind === "label" ? TILE_ICON[tile.icon] : null;
  return (
    <div
      aria-hidden="true"
      className="flex h-[52px] w-12 shrink-0 flex-col items-center justify-center gap-1 rounded-xl border border-border bg-surface"
    >
      <span
        className={cn(
          "font-semibold uppercase leading-none",
          tile.kind === "date" ? "text-[9.5px] tracking-[0.1em] text-accent-ink" : "text-[8.5px] tracking-[0.02em] text-fg-subtle",
        )}
      >
        {tile.kind === "date" ? tile.month : tile.label}
      </span>
      {tile.kind === "date" ? (
        <span className="text-[19px] font-semibold leading-none tabular-nums tracking-tight text-fg">{tile.day}</span>
      ) : (
        I && <I size={17} className="text-fg-muted" />
      )}
    </div>
  );
}

type Status = "saved" | "applied" | null;

export function OpportunityCard({
  opp,
  initialStatus = null,
  showCategory = false,
  index = 0,
}: {
  opp: CardOpportunity;
  initialStatus?: Status;
  showCategory?: boolean;
  index?: number;
}) {
  const { openWithOpportunity } = useChatbot();
  const [prevInitialStatus, setPrevInitialStatus] = useState<Status>(initialStatus);
  const [status, setStatus] = useState<Status>(initialStatus);
  const [saving, setSaving] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);

  if (prevInitialStatus !== initialStatus) {
    setPrevInitialStatus(initialStatus);
    setStatus(initialStatus);
  }

  useEffect(() => {
    return onSavedSync((detail) => {
      if (detail.opportunityId === opp.id) setStatus(detail.status);
    });
  }, [opp.id]);

  const mappable =
    (opp.category === "events" || opp.category === "hackathons") &&
    !opp.is_remote &&
    !!opp.location &&
    !NOT_A_PLACE.test(opp.location.trim()) &&
    !/\b(online|remote|virtual)\b/i.test(opp.location);
  const kind = displayCategory(opp);
  const workMode = workModeLabel(opp);
  const timing = opportunityTiming(opp);
  const points = cardPoints(opp);
  const look = STATUS[timing.tone];
  const reasons = (opp.reasons ?? []).filter(Boolean).slice(0, 2);
  const [nowMs] = useState<number>(() => Date.now());
  const checkedLabel = formatCheckedAgo(opp.last_seen_at ?? opp.updated_at, nowMs);

  const updateSaved = async (next: Status) => {
    if (saving) return;
    const prev = status;
    setStatus(next);
    setSaving(true);
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        setStatus(prev);
        toast.error("Please sign in to save opportunities.");
        return;
      }
      const { error } = next
        ? await supabase.from("saved_opportunities").upsert({ user_id: user.id, opportunity_id: opp.id, status: next })
        : await supabase.from("saved_opportunities").delete().eq("user_id", user.id).eq("opportunity_id", opp.id);
      if (error) {
        setStatus(prev);
        toast.error("Could not update status. Please try again.");
        return;
      }
      emitSavedSync({ opportunityId: opp.id, status: next });
      if (next === "applied") toast.success("Marked as applied");
      else if (next === "saved" && prev === "applied") toast.success("Unmarked as applied (still saved)");
      else if (next === "saved") toast.success("Saved to your list");
      else toast.success("Removed from saved");
    } catch {
      setStatus(prev);
      toast.error("Network error while updating status. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  // Explicit Save toggle: unsaved -> saved; saved/applied -> remove
  const handleSaveToggle = () => {
    void updateSaved(status ? null : "saved");
  };

  // Direct Applied toggle: works even when not saved yet (null -> applied, saved -> applied, applied -> saved)
  const handleAppliedToggle = () => {
    void updateSaved(status === "applied" ? "saved" : "applied");
  };

  const openInChatbot = (initialPrompt?: string) => {
    openWithOpportunity(opp, {
      autoAnalyze: !initialPrompt,
      initialPrompt,
      status,
      onStatusChange: (next) => {
        void updateSaved(next);
      },
    });
  };

  const primaryCtaLabel = opp.category === "courses" ? "View" : opp.category === "competitions" ? "Register" : "Apply";

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 160, damping: 22, delay: Math.min(index, 12) * 0.03 }}
      className="group relative isolate flex flex-col overflow-hidden rounded-[1.35rem] border border-border/80 bg-surface px-4 pb-4 pt-12 max-lg:pt-14 shadow-[0_1px_3px_rgba(0,0,0,0.03),0_6px_18px_-6px_rgba(0,0,0,0.05)] transition-[border-color,box-shadow,transform] duration-250 ease-out hover:-translate-y-1 hover:border-accent/40 hover:shadow-[0_12px_32px_-10px_rgba(0,0,0,0.09),0_0_0_1px_color-mix(in_oklch,var(--accent)_35%,transparent)] dark:shadow-[0_1px_3px_rgba(0,0,0,0.5),0_12px_28px_-12px_rgba(0,0,0,0.8)] dark:hover:shadow-[0_16px_36px_-12px_rgba(0,0,0,0.9),0_0_0_1px_color-mix(in_oklch,var(--accent)_45%,transparent)] sm:px-5 sm:pb-5"
    >
      {/* Subtle shading */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-20 bg-[radial-gradient(130%_85%_at_100%_0%,color-mix(in_oklch,var(--accent)_8%,transparent),transparent_62%)] opacity-80 transition-opacity duration-500 group-hover:opacity-100 dark:bg-[radial-gradient(130%_85%_at_100%_0%,color-mix(in_oklch,var(--accent)_14%,transparent),transparent_62%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-20 bg-[linear-gradient(to_bottom,transparent_35%,oklch(0.12_0.008_145/0.02))] dark:bg-[linear-gradient(to_bottom,transparent_35%,oklch(0_0_0/0.25))]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-8 top-4 -z-10 w-[200px] text-fg opacity-[0.07] transition-[color,opacity] duration-500 ease-out [mask-image:radial-gradient(circle_at_85%_25%,#000_40%,transparent_78%)] group-hover:text-accent group-hover:opacity-[0.22] dark:opacity-[0.10] dark:group-hover:opacity-[0.28]"
      >
        <CategoryArt category={kind} />
      </div>

      {/* Clear, clickable portal section badge at top of card */}
      <Link
        href={`/dashboard/${opp.category}`}
        title={`Browse all in ${CATEGORY_META[opp.category].label}`}
        className="absolute left-4 top-3.5 max-lg:top-3 z-10 inline-flex max-w-[calc(100%-7.5rem)] items-center gap-1.5 rounded-full border border-border/80 bg-surface/90 backdrop-blur-md py-1 max-lg:min-h-9 pl-2.5 pr-3 text-[11px] max-lg:text-xs leading-none text-fg-muted shadow-2xs transition-all hover:border-accent/40 hover:bg-accent-soft hover:text-accent-ink sm:left-5"
      >
        <CategoryIcon category={opp.category} weight="bold" className="size-3.5 shrink-0 text-accent-ink" />
        <span className="font-semibold tracking-tight text-fg">{CATEGORY_META[opp.category].label}</span>
        <span aria-hidden="true" className="text-border-strong">·</span>
        <span className="truncate font-medium text-fg-subtle">{CATEGORY_META[kind].tagline}</span>
      </Link>

      {/* Add to calendar + share */}
      <CardQuickActions opp={opp} />

      {/* Title & match score (primary click opens Opportunity Details sheet, NOT chatbot) */}
      <div className="flex items-start gap-3">
        <OpportunityLogo opp={opp} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-fg-subtle">
            {opp.organization && <span className="truncate font-medium text-fg-muted">{opp.organization}</span>}
            {showCategory && opp.organization && <span aria-hidden="true">·</span>}
            {showCategory && (
              <span className="font-medium text-accent-ink">{CATEGORY_META[opp.category].singular}</span>
            )}
            {(opp.organization || showCategory) && <span aria-hidden="true">·</span>}
            <span className="shrink-0">{sourceLabel(opp.source)}</span>
            {checkedLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span suppressHydrationWarning className="shrink-0">{checkedLabel}</span>
              </>
            )}
          </div>
          <h3 className="mt-0.5 line-clamp-2 min-h-[2.75em] text-[15px] font-semibold leading-snug tracking-tight">
            <button
              type="button"
              onClick={() => setDetailsOpen(true)}
              className="rounded-md text-left transition-colors group-hover:text-accent-ink hover:text-accent-ink after:absolute after:inset-0 after:content-['']"
            >
              {opp.title}
            </button>
          </h3>
        </div>
        {typeof opp.score === "number" && <ScoreRing score={opp.score} size={42} />}
      </div>

      {/* Location & Eligibility badges */}
      <div className="mt-3 flex min-h-6 flex-wrap items-center gap-1.5">
        {opp.evaluation?.eligibility.status === "eligible" && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600/12 px-2 py-0.5 text-[11px] max-lg:text-xs font-medium leading-5 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
            <ShieldCheck size={11} weight="fill" aria-hidden="true" />
            Eligible
          </span>
        )}
        {opp.evaluation?.eligibility.status === "conditional" && (
          <span className={cn("inline-flex items-center gap-1 rounded-full bg-warn/12 px-2 py-0.5 text-[11px] max-lg:text-xs font-medium leading-5", WARN_INK)}>
            <WarningCircle size={11} weight="fill" aria-hidden="true" />
            Check reqs
          </span>
        )}
        {opp.evaluation?.eligibility.status === "ineligible" && (
          <span className="inline-flex items-center gap-1 rounded-full bg-danger/12 px-2 py-0.5 text-[11px] max-lg:text-xs font-medium leading-5 text-danger">
            <Prohibit size={11} weight="fill" aria-hidden="true" />
            Not eligible
          </span>
        )}
        {isRestrictedRegion(opp) && opp.evaluation?.eligibility.status !== "ineligible" && (
          <span className="inline-flex items-center gap-1 rounded-full bg-danger/12 px-2 py-0.5 text-[11px] max-lg:text-xs font-medium leading-5 text-danger">
            <Prohibit size={11} weight="fill" aria-hidden="true" />
            Restricted region
          </span>
        )}
        {opp.location && mappable && (
          <button
            type="button"
            onClick={() => setMapOpen(true)}
            title="See venue on map and get directions"
            aria-label={`View map for ${opp.location}`}
            className="group/loc relative z-10 inline-flex items-center gap-1 max-lg:min-h-9 max-lg:px-3 whitespace-nowrap rounded-full bg-accent-soft px-2 py-0.5 text-[11.5px] max-lg:text-xs font-medium leading-5 text-accent-ink ring-1 ring-transparent transition-[box-shadow,transform] hover:ring-accent/40 active:scale-[0.97]"
          >
            <MapPin size={11} weight="fill" aria-hidden="true" />
            <span className="underline decoration-accent/40 decoration-dotted underline-offset-2 group-hover/loc:decoration-accent">
              {opp.location.length > 28 ? opp.location.slice(0, 27) + "…" : opp.location}
            </span>
          </button>
        )}
        {opp.location && !mappable && (
          <Badge>
            <MapPin size={11} aria-hidden="true" /> {opp.location.length > 28 ? opp.location.slice(0, 27) + "…" : opp.location}
          </Badge>
        )}
        {workMode && <Badge>{workMode}</Badge>}
      </div>

      {/* Concise evidence-based match reasons (only when supported by real matching data) */}
      {reasons.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5" aria-label="Match reasons">
          {reasons.map((r) => {
            const isBlocker = r.startsWith("Not eligible:");
            const isWarn = r.startsWith("Check:");
            return (
              <span
                key={r}
                className={cn(
                  "inline-flex max-w-full items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] max-lg:text-xs font-medium",
                  isBlocker
                    ? "bg-danger/10 text-danger"
                    : isWarn
                      ? `bg-warn/12 ${WARN_INK}`
                      : "bg-accent-soft/65 text-accent-ink",
                )}
              >
                {isBlocker ? (
                  <Prohibit size={10} weight="fill" className="shrink-0" aria-hidden="true" />
                ) : isWarn ? (
                  <WarningCircle size={10} weight="fill" className="shrink-0" aria-hidden="true" />
                ) : (
                  <CheckCircle size={10} weight="fill" className="shrink-0" aria-hidden="true" />
                )}
                <span className="truncate">{r}</span>
              </span>
            );
          })}
        </div>
      )}

      {/* Schedule */}
      <div className="mt-3 rounded-xl border border-border bg-[color-mix(in_oklch,var(--surface-2)_40%,var(--surface))] p-3">
        <div className="flex items-start gap-3">
          <CalendarTile tile={timing.tile} />
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <p className="min-w-0 truncate max-lg:whitespace-normal max-lg:[overflow-wrap:anywhere] text-[13.5px] font-semibold leading-5 tracking-tight tabular-nums" title={timing.primary}>
                {timing.primary}
              </p>
              {timing.tile.kind === "date" && (
                <span
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-px text-[10px] max-lg:text-xs font-medium uppercase leading-4 tracking-wide",
                    look.pill,
                  )}
                >
                  {timing.tone === "live" && <span className="size-1.5 animate-pulse rounded-full bg-current" />}
                  {timing.status}
                </span>
              )}
            </div>
            {timing.secondary && <p className="mt-0.5 text-[12px] leading-[18px] text-fg-muted tabular-nums">{timing.secondary}</p>}
            {timing.countdown && (
              <p suppressHydrationWarning className={cn("mt-0.5 text-[12px] font-medium leading-[18px] tabular-nums", look.countdown)}>
                {timing.countdown}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Key points */}
      {points.length > 0 && (
        <ul className="mt-3 grid gap-1.5" aria-label="About this opportunity">
          {points.map((p) => {
            const at = p.indexOf(": ");
            const label = at > 0 && at <= 14 ? p.slice(0, at) : null;
            return (
              <li key={p} className="flex items-start gap-2 text-[12.5px] leading-[18px] text-fg-muted">
                <span aria-hidden="true" className="mt-[7px] size-1 shrink-0 rounded-full bg-accent" />
                <span className="min-w-0 line-clamp-2 [overflow-wrap:anywhere]" title={p}>
                  {label ? (
                    <>
                      <span className="font-medium text-fg">{label}:</span> {p.slice(at + 2)}
                    </>
                  ) : (
                    p
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {/* Spacer */}
      <div aria-hidden="true" className="min-h-4 flex-1" />

      {/* Responsive wrapping action bar: distinct predictable actions, zero overflow at 320px */}
      <div className="relative z-10 flex flex-wrap items-center gap-1.5 border-t border-border/80 pt-3.5 max-sm:grid max-sm:grid-cols-2">
        <button
          type="button"
          onClick={() => setDetailsOpen(true)}
          aria-label={`View details for ${opp.title}`}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium max-lg:h-11 max-sm:justify-center text-fg-muted transition-all hover:bg-surface-2 hover:text-fg active:scale-95"
        >
          <Info size={14} aria-hidden="true" />
          <span>Details</span>
        </button>

        <button
          type="button"
          disabled={saving}
          onClick={handleSaveToggle}
          aria-pressed={!!status}
          aria-label={status ? `Remove ${opp.title} from saved` : `Save ${opp.title}`}
          className={cn(
            "inline-flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium max-lg:h-11 max-sm:justify-center transition-all active:scale-95 disabled:opacity-50",
            status ? "bg-accent-soft text-accent-ink ring-1 ring-accent/30 font-semibold" : "text-fg-muted hover:bg-surface-2 hover:text-fg",
          )}
        >
          <BookmarkSimple size={14} weight={status ? "fill" : "regular"} aria-hidden="true" />
          <span>{status ? "Saved" : "Save"}</span>
        </button>

        <button
          type="button"
          disabled={saving}
          onClick={handleAppliedToggle}
          aria-pressed={status === "applied"}
          aria-label={status === "applied" ? `Unmark ${opp.title} as applied` : `Mark ${opp.title} as applied`}
          className={cn(
            "inline-flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium max-lg:h-11 max-sm:justify-center transition-all active:scale-95 disabled:opacity-50",
            status === "applied"
              ? "bg-accent-soft text-accent-ink ring-1 ring-accent/30 font-semibold"
              : "text-fg-muted hover:bg-surface-2 hover:text-fg",
          )}
        >
          <CheckCircle size={14} weight={status === "applied" ? "fill" : "regular"} aria-hidden="true" />
          <span>{status === "applied" ? "Applied" : "Mark applied"}</span>
        </button>

        <button
          type="button"
          onClick={() => openInChatbot()}
          aria-label={`Ask AI about ${opp.title}`}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium max-lg:h-11 max-sm:justify-center text-fg-muted transition-all hover:bg-accent-soft/70 hover:text-accent-ink active:scale-95"
        >
          <ChatCircleDots size={14} aria-hidden="true" />
          <span>Ask AI</span>
        </button>

        <a
          href={opp.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${primaryCtaLabel} for ${opp.title} (opens in new tab)`}
          className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-xl bg-fg px-3.5 text-xs font-semibold max-lg:h-11 max-sm:col-span-2 max-sm:ml-0 max-sm:justify-center text-bg shadow-2xs transition-all hover:opacity-90 active:scale-95"
        >
          {primaryCtaLabel}
          <ArrowSquareOut size={13} aria-hidden="true" />
        </a>
      </div>

      {/* Proper opportunity details sheet (no automatic AI calls) */}
      <InsightSheet
        open={detailsOpen}
        onClose={() => setDetailsOpen(false)}
        opp={opp}
        status={status}
        saving={saving}
        mappable={mappable}
        onSaveToggle={handleSaveToggle}
        onAppliedToggle={handleAppliedToggle}
        onAskAI={openInChatbot}
        onOpenMap={mappable ? () => setMapOpen(true) : undefined}
      />

      {mapOpen && opp.location && (
        <LocationMapDialog title={opp.title} location={opp.location} organization={opp.organization} onClose={() => setMapOpen(false)} />
      )}
    </motion.article>
  );
}
