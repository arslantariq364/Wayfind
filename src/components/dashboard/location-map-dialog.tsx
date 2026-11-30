"use client";

// Event location popup: asks for the viewer's location, geocodes the venue
// (/api/geocode), then draws both on a themed map with the driving route between
// them (OSRM) and the distance / drive time. Falls back gracefully: no location
// permission -> just the venue; too far to drive -> straight-line distance.

import "leaflet/dist/leaflet.css";
import { ArrowSquareOut, Car, CrosshairSimple, MapPin, NavigationArrow, Ruler, X } from "@phosphor-icons/react";
import type { LatLngBounds, LatLngExpression, Map as LeafletMap } from "leaflet";
import { motion } from "motion/react";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useDialog } from "@/lib/use-dialog";

type Point = { lat: number; lng: number };
type Venue = Point & { label: string; precision: "exact" | "approximate" };
type Route = { km: number; minutes: number | null; mode: "drive" | "straight"; line: [number, number][] };

type Phase = "locating" | "geocoding" | "routing" | "ready" | "venue-only" | "error";

/** Remembered for the session so a second popup doesn't ask again. */
let cachedUser: Point | null = null;

const DRIVE_LIMIT_KM = 1500;

function haversineKm(a: Point, b: Point) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

function fmtKm(km: number) {
  return km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km).toLocaleString()} km`;
}

function fmtMinutes(min: number) {
  if (min < 60) return `${Math.max(1, Math.round(min))} min`;
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return m ? `${h} h ${m} min` : `${h} h`;
}

function getUserLocation(): Promise<Point> {
  if (cachedUser) return Promise.resolve(cachedUser);
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) return reject(new Error("unsupported"));
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        cachedUser = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        resolve(cachedUser);
      },
      (err) => reject(err),
      { enableHighAccuracy: false, timeout: 12_000, maximumAge: 5 * 60_000 },
    );
  });
}

async function getVenue(location: string, hint: string): Promise<Venue> {
  const res = await fetch(`/api/geocode?q=${encodeURIComponent(location)}&hint=${encodeURIComponent(hint)}`);
  if (!res.ok) throw new Error(res.status === 404 ? "not-found" : "geocode-failed");
  return res.json();
}

async function getRoute(from: Point, to: Point): Promise<Route> {
  const straight = haversineKm(from, to);
  const straightRoute: Route = { km: straight, minutes: null, mode: "straight", line: [[from.lat, from.lng], [to.lat, to.lng]] };
  if (straight > DRIVE_LIMIT_KM) return straightRoute;
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`;
    const res = await fetch(url, { signal: AbortSignal.timeout(9000) });
    const data = await res.json();
    const r = data?.routes?.[0];
    if (!r) return straightRoute;
    return {
      km: r.distance / 1000,
      minutes: r.duration / 60,
      mode: "drive",
      line: (r.geometry.coordinates as [number, number][]).map(([lng, lat]) => [lat, lng]),
    };
  } catch {
    return straightRoute;
  }
}

function pinHtml(kind: "you" | "venue") {
  if (kind === "you") {
    return `<span class="wf-you"><span class="wf-you-ring"></span><span class="wf-you-dot"></span><span class="wf-you-tag">You</span></span>`;
  }
  return `<span class="wf-venue"><svg viewBox="0 0 24 32" width="30" height="40" aria-hidden="true"><path d="M12 0C5.4 0 0 5.3 0 11.9 0 20.8 12 32 12 32s12-11.2 12-20.1C24 5.3 18.6 0 12 0z" style="fill:var(--accent)"/><circle cx="12" cy="12" r="4.6" style="fill:var(--surface)"/></svg></span>`;
}

export function LocationMapDialog({
  title,
  location,
  organization,
  onClose,
}: {
  title: string;
  location: string;
  /** Organiser name; with the title it often names the venue ("GDG on Campus FAST NUCES Lahore"). */
  organization?: string | null;
  onClose: () => void;
}) {
  const headingId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const mapEl = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const [phase, setPhase] = useState<Phase>("locating");
  const [venue, setVenue] = useState<Venue | null>(null);
  const [user, setUser] = useState<Point | null>(null);
  const [route, setRoute] = useState<Route | null>(null);
  const [locNote, setLocNote] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const routeBounds = useRef<LatLngBounds | null>(null);
  /** "venue" = street-level close-up of the venue; "route" = whole trip. Long trips open on the venue. */
  const [view, setView] = useState<"venue" | "route">("venue");
  const venueZoom = venue?.precision === "exact" ? 17 : 15;

  const flyTo = (next: "venue" | "route") => {
    setView(next);
    const map = mapRef.current;
    if (!map || !venue) return;
    if (next === "route" && routeBounds.current) map.flyToBounds(routeBounds.current, { padding: [48, 48], maxZoom: 15, duration: 0.9 });
    else map.flyTo([venue.lat, venue.lng], venueZoom, { duration: 0.9 });
  };

  useDialog({
    open: true,
    onClose,
    containerRef: dialogRef,
    initialFocusRef: closeBtnRef,
    lockScroll: true,
    trapFocus: true,
    restoreFocus: true,
  });

  // Pipeline: location (in parallel with geocoding) -> route -> draw.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const userP = getUserLocation().then(
        (p) => ({ ok: true as const, p }),
        (e: GeolocationPositionError | Error) => ({ ok: false as const, e }),
      );
      const venueP = getVenue(location, [title, organization].filter(Boolean).join(" · "));
      if (!cancelled) setPhase("locating");

      let v: Venue;
      try {
        v = await venueP;
      } catch (e) {
        if (!cancelled) setPhase("error");
        console.warn("venue lookup failed", e);
        return;
      }
      if (cancelled) return;
      setVenue(v);

      const u = await userP;
      if (cancelled) return;
      if (!u.ok) {
        const denied = "code" in u.e && u.e.code === 1;
        setLocNote(denied ? "Location access is off, so we can't show the distance from you." : "We couldn't get your location right now.");
        setPhase("venue-only");
        return;
      }
      setUser(u.p);
      setPhase("routing");
      const r = await getRoute(u.p, v);
      if (cancelled) return;
      setRoute(r);
      setPhase("ready");
    })();
    return () => {
      cancelled = true;
    };
  }, [location, title, organization, attempt]);

  // Draw / redraw the map whenever the data changes.
  useEffect(() => {
    if (!venue || !mapEl.current) return;
    let disposed = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (disposed || !mapEl.current) return;
      mapRef.current?.remove();
      const map = L.map(mapEl.current, { zoomControl: false, attributionControl: true, scrollWheelZoom: true });
      mapRef.current = map;
      L.control.zoom({ position: "bottomright" }).addTo(map);
      // OpenStreetMap's standard tiles: no key needed (light, user-triggered use fits their policy).
      // Dark mode darkens the tile layer with a CSS filter (see .dark .leaflet-tile-pane in globals.css).
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(map);

      const venueLL: LatLngExpression = [venue.lat, venue.lng];
      L.marker(venueLL, { icon: L.divIcon({ html: pinHtml("venue"), className: "", iconSize: [30, 40], iconAnchor: [15, 40] }) })
        .addTo(map)
        .bindTooltip(location, { direction: "top", offset: [0, -38] });

      if (user && route) {
        const line = L.polyline(route.line, {
          color: "#10b981", // overridden by .wf-line (CSS can use the theme variable; SVG attributes can't)
          weight: route.mode === "drive" ? 5 : 3,
          opacity: 0.95,
          dashArray: route.mode === "straight" ? "8 10" : undefined,
          lineCap: "round",
          className: "wf-line",
        }).addTo(map);
        L.marker([user.lat, user.lng], { icon: L.divIcon({ html: pinHtml("you"), className: "", iconSize: [18, 18], iconAnchor: [9, 9] }) }).addTo(map);
        routeBounds.current = line.getBounds();
        const startOnRoute = route.mode === "drive" && route.km < 25;
        setView(startOnRoute ? "route" : "venue");
        if (startOnRoute) map.fitBounds(routeBounds.current, { padding: [48, 48], maxZoom: 15 });
        else map.setView(venueLL, venue.precision === "exact" ? 17 : 15);
        // Draw the route in.
        const path = (line as unknown as { _path?: SVGPathElement })._path;
        if (path && route.mode === "drive") {
          const len = path.getTotalLength();
          path.style.strokeDasharray = `${len}`;
          path.style.strokeDashoffset = `${len}`;
          requestAnimationFrame(() => {
            path.style.transition = "stroke-dashoffset 1.2s cubic-bezier(0.16,1,0.3,1)";
            path.style.strokeDashoffset = "0";
          });
        }
      } else {
        map.setView(venueLL, venue.precision === "exact" ? 17 : 14);
      }
    })();
    return () => {
      disposed = true;
    };
  }, [venue, user, route, location]);

  useEffect(() => () => {
    mapRef.current?.remove();
  }, []);

  const destination = venue ? `${venue.lat},${venue.lng}` : encodeURIComponent(location);
  const gmaps = user
    ? `https://www.google.com/maps/dir/?api=1&origin=${user.lat},${user.lng}&destination=${destination}`
    : `https://www.google.com/maps/search/?api=1&query=${venue ? destination : encodeURIComponent(location)}`;
  const osm = venue
    ? `https://www.openstreetmap.org/?mlat=${venue.lat}&mlon=${venue.lng}#map=16/${venue.lat}/${venue.lng}`
    : `https://www.openstreetmap.org/search?query=${encodeURIComponent(location)}`;

  const status: Record<Phase, string | null> = {
    locating: "Finding the venue and your location…",
    geocoding: "Finding the venue…",
    routing: "Planning a route…",
    ready: null,
    "venue-only": null,
    error: null,
  };

  return createPortal(
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-labelledby={headingId}>
      <motion.div
        className="absolute inset-0 bg-fg/30 backdrop-blur-[3px]"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        onClick={onClose}
      />
      <motion.div
        ref={dialogRef}
        tabIndex={-1}
        initial={{ opacity: 0, y: 40, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: "spring", stiffness: 300, damping: 30 }}
        className="absolute inset-x-0 bottom-0 flex max-h-[94dvh] flex-col overflow-hidden rounded-t-[1.75rem] border border-border bg-surface shadow-[0_30px_80px_-30px_oklch(0.2_0.03_260/0.5)] outline-none sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-[min(92vw,720px)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[1.75rem]"
      >
        {/* Header */}
        <div className="flex shrink-0 items-start gap-3 px-5 pb-3.5 pt-4 sm:px-6 sm:pb-4 sm:pt-5">
          <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent-ink">
            <MapPin size={20} weight="fill" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium uppercase tracking-wider text-fg-subtle">Event location</p>
            <h2 id={headingId} className="mt-0.5 line-clamp-1 text-base font-semibold tracking-tight">{title}</h2>
            <p className="mt-0.5 line-clamp-2 text-sm text-fg-muted">{location}</p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close location map"
            className="grid size-10 shrink-0 place-items-center rounded-xl text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg max-lg:size-11"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable body so short landscape screens never clip details or action buttons */}
        <div className="min-h-0 flex-1 overflow-y-auto">
        {/* Map */}
        <div className="relative mx-3 h-[clamp(180px,38dvh,380px)] overflow-hidden rounded-[1.25rem] border border-border bg-surface-2 sm:mx-4">
          <div ref={mapEl} className="absolute inset-0 touch-none" />
          {phase === "ready" && route && (
            <div className="absolute left-3 top-3 z-[500] flex rounded-xl border border-border bg-surface/95 p-0.5 shadow-[var(--shadow)] backdrop-blur" role="tablist" aria-label="Map view">
              {(["venue", "route"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  role="tab"
                  aria-selected={view === v}
                  onClick={() => flyTo(v)}
                  className={`h-8 max-lg:h-10 rounded-[10px] px-3 text-xs font-semibold transition-colors ${view === v ? "bg-fg text-bg" : "text-fg-muted hover:text-fg"}`}
                >
                  {v === "venue" ? "Venue" : "Route"}
                </button>
              ))}
            </div>
          )}
          {status[phase] && (
            <div className="pointer-events-none absolute inset-0 grid place-items-center">
              <span className="flex items-center gap-2 rounded-full bg-surface/95 px-3.5 py-2 text-sm font-medium shadow-[var(--shadow)] backdrop-blur">
                <span className="size-3.5 animate-spin rounded-full border-2 border-accent border-r-transparent" />
                {status[phase]}
              </span>
            </div>
          )}
          {phase === "error" && (
            <div className="absolute inset-0 grid place-items-center p-6 text-center">
              <div>
                <p className="font-medium">We couldn’t find this place on the map.</p>
                <p className="mt-1 text-sm text-fg-muted">Try opening it in Google Maps instead.</p>
              </div>
            </div>
          )}
        </div>

        {/* Details */}
        <div className="grid gap-3 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 sm:px-6">
          {phase === "ready" && route && (
            <div className="grid grid-cols-2 gap-2.5">
              <Stat icon={<Ruler size={16} />} label={route.mode === "drive" ? "Driving distance" : "Straight-line distance"} value={fmtKm(route.km)} />
              <Stat
                icon={<Car size={16} />}
                label="Drive time"
                value={route.minutes != null ? fmtMinutes(route.minutes) : "Too far to drive"}
              />
            </div>
          )}
          {phase === "venue-only" && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface-2 px-4 py-3">
              <p className="text-sm text-fg-muted">{locNote}</p>
              <button
                type="button"
                onClick={() => {
                  cachedUser = null;
                  setAttempt((n) => n + 1);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-sm font-medium max-lg:h-11"
              >
                <CrosshairSimple size={15} /> Use my location
              </button>
            </div>
          )}
          {venue?.precision === "exact" && (
            <p className="flex items-start gap-1.5 text-xs text-fg-muted">
              <MapPin size={13} weight="fill" className="mt-px shrink-0 text-accent" />
              <span>Pinned at <span className="font-medium text-fg">{venue.label.split(",").slice(0, 2).join(",")}</span></span>
            </p>
          )}
          {venue?.precision === "approximate" && (
            <p className="text-xs text-fg-subtle">We couldn’t find the exact building, so the pin shows the nearest street or area.</p>
          )}

          <div className="flex flex-col gap-2 sm:flex-row">
            <a
              href={gmaps}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-fg text-sm font-semibold text-bg transition-transform active:scale-[0.98]"
            >
              <NavigationArrow size={16} weight="fill" /> {user ? "Directions in Google Maps" : "Open in Google Maps"}
            </a>
            <a
              href={osm}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-border px-4 text-sm font-medium text-fg-muted transition-colors hover:text-fg"
            >
              OpenStreetMap <ArrowSquareOut size={14} />
            </a>
          </div>
        </div>
        </div>
      </motion.div>
    </div>,
    document.body,
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-surface-2 px-4 py-3">
      <p className="flex items-center gap-1.5 text-xs text-fg-subtle">
        {icon} {label}
      </p>
      <p className="mt-1 text-lg font-semibold tabular-nums tracking-tight">{value}</p>
    </div>
  );
}
