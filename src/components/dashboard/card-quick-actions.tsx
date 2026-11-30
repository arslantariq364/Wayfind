"use client";

// Two small round buttons in a card's top-right corner:
// - Calendar (only when the listing has an upcoming start date or deadline): Google Calendar,
//   or an .ics file for Apple Calendar / Outlook / phone calendars.
// - Share: the phone's native share sheet when available, otherwise WhatsApp / copy link.

import { CalendarPlus, Check, DownloadSimple, GoogleLogo, LinkSimple, ShareNetwork, WhatsappLogo } from "@phosphor-icons/react";
import type { Icon } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { calendarEventFor, downloadIcs, googleCalendarUrl } from "@/lib/calendar";
import { cn } from "@/lib/utils";

type Opp = {
  id: string;
  title: string;
  organization?: string | null;
  url: string;
  location?: string | null;
  is_remote?: boolean;
  starts_at?: string | null;
  ends_at?: string | null;
  deadline?: string | null;
};

type Item = { label: string; icon: Icon; onSelect: () => void };

function shareText(o: Opp) {
  const by = o.organization ? ` by ${o.organization}` : "";
  const dl = o.deadline ? ` Deadline: ${new Date(o.deadline).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}.` : "";
  return `${o.title}${by}.${dl}`;
}

export function CardQuickActions({ opp }: { opp: Opp }) {
  const [open, setOpen] = useState<null | "cal" | "share">(null);
  const [copied, setCopied] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  // Computed on click-time data only; the date check is stable enough for rendering.
  const [event] = useState(() => calendarEventFor(opp));

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(opp.url);
      setCopied(true);
      toast.success("Link copied");
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Could not copy the link");
    }
  };

  const onShare = async () => {
    // Phones (and some desktops) have a native share sheet: WhatsApp, Telegram, email...
    if (typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches) {
      try {
        await navigator.share({ title: opp.title, text: shareText(opp), url: opp.url });
      } catch {
        /* dismissed */
      }
      return;
    }
    setOpen((o) => (o === "share" ? null : "share"));
  };

  const calItems: Item[] = event
    ? [
        { label: "Google Calendar", icon: GoogleLogo, onSelect: () => window.open(googleCalendarUrl(event), "_blank", "noopener,noreferrer") },
        {
          label: "Apple / Outlook (.ics)",
          icon: DownloadSimple,
          onSelect: () => {
            downloadIcs(event);
            toast.success("Calendar file downloaded");
          },
        },
      ]
    : [];
  const shareItems: Item[] = [
    {
      label: "WhatsApp",
      icon: WhatsappLogo,
      onSelect: () =>
        window.open(`https://wa.me/?text=${encodeURIComponent(`${shareText(opp)}\n${opp.url}`)}`, "_blank", "noopener,noreferrer"),
    },
    { label: copied ? "Copied" : "Copy link", icon: copied ? Check : LinkSimple, onSelect: () => void copy() },
  ];

  const btn =
    "grid size-8 place-items-center rounded-full border border-border/80 bg-surface/90 text-fg-muted shadow-2xs backdrop-blur-md transition-all hover:border-accent/40 hover:bg-accent-soft hover:text-accent-ink active:scale-95 max-lg:size-9";

  return (
    <div ref={rootRef} className="absolute right-4 top-3 z-20 flex items-center gap-1.5 max-lg:top-2.5 sm:right-5">
      {event && (
        <button
          type="button"
          aria-label={event.kind === "deadline" ? `Add the ${opp.title} deadline to your calendar` : `Add ${opp.title} to your calendar`}
          title={event.kind === "deadline" ? "Add deadline to calendar" : "Add to calendar"}
          aria-expanded={open === "cal"}
          aria-haspopup="menu"
          onClick={() => setOpen((o) => (o === "cal" ? null : "cal"))}
          className={cn(btn, open === "cal" && "border-accent/40 bg-accent-soft text-accent-ink")}
        >
          <CalendarPlus size={15} />
        </button>
      )}
      <button
        type="button"
        aria-label={`Share ${opp.title}`}
        title="Share"
        aria-expanded={open === "share"}
        aria-haspopup="menu"
        onClick={() => void onShare()}
        className={cn(btn, open === "share" && "border-accent/40 bg-accent-soft text-accent-ink")}
      >
        <ShareNetwork size={15} />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: -4, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 500, damping: 34 }}
            className="absolute right-0 top-[calc(100%+6px)] w-52 origin-top-right rounded-2xl bg-surface p-1.5 shadow-[0_16px_40px_-12px_oklch(0.2_0.02_260/0.35)] ring-1 ring-border"
          >
            {open === "cal" && event && (
              <p className="px-2.5 pb-1.5 pt-1 text-[11px] font-medium uppercase tracking-wider text-fg-subtle">
                {event.kind === "deadline" ? "Add deadline" : "Add event"}
              </p>
            )}
            {(open === "cal" ? calItems : shareItems).map((it) => (
              <button
                key={it.label}
                type="button"
                role="menuitem"
                onClick={() => {
                  it.onSelect();
                  if (it.icon !== LinkSimple) setOpen(null);
                }}
                className="flex h-10 w-full items-center gap-2.5 rounded-xl px-2.5 text-left text-sm text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
              >
                <it.icon size={16} className="shrink-0" />
                {it.label}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
