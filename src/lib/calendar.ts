// "Add to calendar" for a listing: a Google Calendar link and a downloadable .ics file
// (Apple Calendar, Outlook, phone calendars). Events with a start date become that event;
// otherwise a future deadline becomes a one-hour "Deadline" block ending at the deadline,
// with a reminder the day before. Timed (UTC) events, so every calendar app shows them in
// the viewer's own timezone.

type CalendarSource = {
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

export type CalendarEvent = {
  uid: string;
  title: string;
  start: Date;
  end: Date;
  details: string;
  location: string;
  kind: "event" | "deadline";
};

const HOUR = 3_600_000;

export function calendarEventFor(o: CalendarSource, now = Date.now()): CalendarEvent | null {
  const start = o.starts_at ? new Date(o.starts_at) : null;
  const end = o.ends_at ? new Date(o.ends_at) : null;
  const deadline = o.deadline ? new Date(o.deadline) : null;
  const where = o.is_remote ? "Online" : (o.location ?? "");
  const org = o.organization ? ` (${o.organization})` : "";

  // Upcoming or ongoing event: use its own dates.
  if (start && !Number.isNaN(+start) && (end ? +end : +start + 2 * HOUR) > now) {
    const e = end && !Number.isNaN(+end) && +end > +start ? end : new Date(+start + 2 * HOUR);
    return {
      uid: `${o.id}-event@wayfind`,
      title: `${o.title}${org}`,
      start,
      end: e,
      details: `${deadline && +deadline > now ? `Apply by ${deadline.toUTCString()}\n` : ""}Details: ${o.url}\n\nSaved from Wayfind`,
      location: where,
      kind: "event",
    };
  }

  // Otherwise the application deadline.
  if (deadline && !Number.isNaN(+deadline) && +deadline > now) {
    return {
      uid: `${o.id}-deadline@wayfind`,
      title: `Deadline: ${o.title}${org}`,
      start: new Date(+deadline - HOUR),
      end: deadline,
      details: `Application deadline.\nApply here: ${o.url}\n\nSaved from Wayfind`,
      location: where,
      kind: "deadline",
    };
  }
  return null;
}

/** 20261130T183000Z */
function stamp(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

export function googleCalendarUrl(e: CalendarEvent): string {
  const p = new URLSearchParams({
    action: "TEMPLATE",
    text: e.title,
    dates: `${stamp(e.start)}/${stamp(e.end)}`,
    details: e.details,
    location: e.location,
  });
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}

/** Escapes text for an iCalendar value and folds lines at 75 octets (RFC 5545). */
function icsText(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
}
function fold(line: string): string {
  const out: string[] = [];
  let rest = line;
  while (rest.length > 74) {
    out.push(rest.slice(0, 74));
    rest = ` ${rest.slice(74)}`;
  }
  out.push(rest);
  return out.join("\r\n");
}

export function icsFile(e: CalendarEvent): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Wayfind//Opportunities//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${e.uid}`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(e.start)}`,
    `DTEND:${stamp(e.end)}`,
    `SUMMARY:${icsText(e.title)}`,
    `DESCRIPTION:${icsText(e.details)}`,
    ...(e.location ? [`LOCATION:${icsText(e.location)}`] : []),
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${icsText(e.kind === "deadline" ? "Deadline tomorrow" : "Starts tomorrow")}`,
    "TRIGGER:-P1D",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

export function downloadIcs(e: CalendarEvent) {
  const blob = new Blob([icsFile(e)], { type: "text/calendar;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${e.title.replace(/[^\w\- ]+/g, "").trim().slice(0, 60) || "event"}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
