"use client";

// Halftone Wordmark Footer (adapted from 21st.dev).
// A footer whose wordmark is set enormous, cropped by the bottom edge and printed
// as a field of halftone dots. Dots part around the pointer on springs and warm
// toward the accent as they're pushed; a click sends a shock ring through the word.
//
// Colours and faces are CSS values, so theme tokens work directly
// (e.g. `var(--fg)`, `var(--font-geist-sans)`). They are resolved from the
// computed style on every layout and re-resolved when the light/dark class on
// <html> changes, so the canvas follows the site theme.

import * as React from "react";

export interface HalftonePalette {
  /** Footer background. Any CSS colour, including var(--token). */
  background: string;
  /** Text colour. */
  ink: string;
  /** Dot colour at rest. Defaults to `ink`. */
  dot?: string;
  /** Colour a dot warms toward as it is pushed off its place. */
  warm: string;
}

export interface FooterLink {
  label: string;
  href?: string;
  external?: boolean;
}

export interface FooterColumn {
  title: string;
  links: FooterLink[];
}

export interface HalftoneWordmarkFooterProps {
  /** The giant word printed in dots. Lowercase reads best. */
  wordmark?: string;
  /** Top-left brand line. */
  label?: React.ReactNode;
  /** Muted lines under it. */
  meta?: React.ReactNode;
  /** Link columns along the top. */
  columns?: FooterColumn[];
  /** Small text on the left of the hairline row. */
  note?: React.ReactNode;
  /** Show the back-to-top button. */
  backToTop?: boolean;
  palette?: Partial<HalftonePalette>;
  /** Distance between dot centres, in CSS px. */
  dotGap?: number;
  /** How far the pointer pushes, in CSS px. */
  radius?: number;
  /** Fraction of the width the word fills, centred. */
  fill?: number;
  /** Pointer push strength. */
  push?: number;
  /** How much of the word's cap height hangs below the bottom edge, 0–0.6. */
  crop?: number;
  /** Print grain over everything, 0–1. */
  grain?: number;
  /** Pointer and click response. */
  interactive?: boolean;
  /** Face for the wordmark (CSS font-family or var()). */
  fontFamily?: string;
  fontWeight?: number;
  /** Face for the small type (CSS font-family or var()). */
  monoFamily?: string;
  /** Root height: a definite length (clamp() is fine), or "auto" to size to the links plus bottom padding. */
  height?: string;
  className?: string;
  /** Render only the dotted wordmark (no links or rule), as a decorative block inside another footer. */
  bare?: boolean;
}

const DEFAULT_PALETTE: HalftonePalette = {
  background: "var(--bg)",
  ink: "var(--fg)",
  dot: "var(--fg)",
  warm: "var(--accent)",
};

const SANS_STACK = '"Helvetica Neue", Arial, system-ui, sans-serif';
const MONO_STACK = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

// #region halftone helpers

/** Dot radius for a cell coverage in [0, 1]: area-true, so tone stays even. */
export function hwfRadius(coverage: number, gap: number) {
  const c = coverage < 0 ? 0 : coverage > 1 ? 1 : coverage;
  return Math.sqrt(c) * gap * 0.56;
}

/** One spring step toward home plus the pointer push. Returns [x, y, vx, vy]. */
export function hwfStep(
  x: number, y: number, vx: number, vy: number,
  hx: number, hy: number, px: number, py: number, r: number, push = 2.6,
) {
  const dx = x - px;
  const dy = y - py;
  const d2 = dx * dx + dy * dy;
  if (r > 0 && d2 < r * r) {
    const d = Math.sqrt(d2) + 0.001;
    const f = (1 - d / r) * push;
    vx += (dx / d) * f;
    vy += (dy / d) * f;
  }
  vx = (vx + (hx - x) * 0.05) * 0.84;
  vy = (vy + (hy - y) * 0.05) * 0.84;
  return [x + vx, y + vy, vx, vy];
}

/** 0 at home, 1 once the dot is `span` px or more away. */
export function hwfWarmth(x: number, y: number, hx: number, hy: number, span: number) {
  const d = Math.hypot(x - hx, y - hy);
  return span > 0 ? Math.min(1, d / span) : 0;
}

/** Font size that sets `measured` (width at 100px) to fill `width`. */
export function hwfFitSize(measured: number, width: number) {
  return measured > 0 ? (width / measured) * 100 : 0;
}

/** Any CSS colour the canvas understands (hex, rgb, oklch…) → [r, g, b]. */
function toRgb(color: string, fallback: [number, number, number]): [number, number, number] {
  const c = document.createElement("canvas");
  c.width = c.height = 1;
  const x = c.getContext("2d", { willReadFrequently: true });
  if (!x || !color) return fallback;
  x.fillStyle = `rgb(${fallback.join(",")})`;
  x.fillStyle = color;
  x.fillRect(0, 0, 1, 1);
  const d = x.getImageData(0, 0, 1, 1).data;
  return [d[0], d[1], d[2]];
}
// #endregion

const HWF_CSS = `
.hwf-root {
  position: relative; width: 100%; overflow: hidden; isolation: isolate;
  background: var(--hwf-bg); color: var(--hwf-ink); -webkit-font-smoothing: antialiased;
}
.hwf-root canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; max-width: none; }
.hwf-top {
  position: relative; z-index: 1; display: grid; grid-template-columns: minmax(0, 1.25fr) repeat(var(--hwf-cols), minmax(0, 1fr));
  gap: 24px; padding: clamp(28px, 3.6vw, 48px) clamp(16px, 3.4vw, 44px) 0;
  font-family: var(--hwf-mono); font-size: 11px; letter-spacing: .16em; text-transform: uppercase; line-height: 1.9;
}
.hwf-brand strong { display: flex; align-items: center; gap: 8px; font-weight: 500; letter-spacing: .16em; }
.hwf-brand span { display: block; color: var(--hwf-muted); }
.hwf-col h3 { margin: 0 0 2px; font: inherit; color: var(--hwf-muted); font-weight: 500; }
.hwf-col ul { list-style: none; margin: 0; padding: 0; }
.hwf-col a, .hwf-up {
  color: inherit; text-decoration: none; opacity: .82; background: none; border: 0; padding: 0;
  font: inherit; letter-spacing: inherit; text-transform: inherit; cursor: pointer;
  background-image: linear-gradient(var(--hwf-warm), var(--hwf-warm)); background-size: 0% 1px;
  background-repeat: no-repeat; background-position: 0 100%;
  transition: opacity .25s ease, color .25s ease, background-size .35s cubic-bezier(.2,.7,.1,1);
}
.hwf-col a:hover, .hwf-up:hover { opacity: 1; background-size: 100% 1px; }
.hwf-col a:focus-visible, .hwf-up:focus-visible { outline: 1px solid var(--hwf-warm); outline-offset: 3px; opacity: 1; }
.hwf-rule {
  position: relative; z-index: 1; display: flex; justify-content: space-between; align-items: center; gap: 16px;
  margin: clamp(20px, 2.6vw, 32px) clamp(16px, 3.4vw, 44px) 0; padding-top: 12px;
  border-top: 1px solid var(--hwf-line);
  font-family: var(--hwf-mono); font-size: 11px; letter-spacing: .16em; text-transform: uppercase;
}
.hwf-note { color: var(--hwf-muted); }
.hwf-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@media (max-width: 720px) {
  .hwf-top { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); row-gap: 20px; }
  .hwf-brand { grid-column: 1 / -1; }
  .hwf-rule { flex-direction: column; align-items: flex-start; gap: 8px; }
}
@media (prefers-reduced-motion: reduce) {
  .hwf-col a, .hwf-up { transition: none; }
}
`;

export default function HalftoneWordmarkFooter({
  wordmark = "wayfind",
  label = "Wayfind",
  meta,
  columns = [],
  note,
  backToTop = true,
  palette,
  dotGap = 6,
  radius = 80,
  crop = 0.2,
  fill = 1.02,
  push = 2.6,
  grain = 0.5,
  interactive = true,
  fontFamily = SANS_STACK,
  fontWeight = 800,
  monoFamily = MONO_STACK,
  height = "560px",
  className = "",
  bare = false,
}: HalftoneWordmarkFooterProps) {
  const colors = { ...DEFAULT_PALETTE, ...palette };
  const dotColor = colors.dot ?? colors.ink;
  const rootRef = React.useRef<HTMLElement | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const opts = React.useRef({ fill, push, dotGap, radius, crop, grain, interactive, fontWeight, wordmark });
  React.useEffect(() => {
    opts.current = { fill, push, dotGap, radius, crop, grain, interactive, fontWeight, wordmark };
  });
  const key = [fill, push, wordmark, dotGap, crop, grain, fontFamily, fontWeight, colors.background, dotColor, colors.warm].join("|");

  React.useEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    if (!root || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0;
    let h = 0;
    let dpr = 1;
    let px = -1e5;
    let py = -1e5;
    let raf = 0;
    let visible = true;
    let awake = true;
    let ring = { x: 0, y: 0, t: -1 };
    let dots = new Float32Array(0); // x, y, vx, vy, hx, hy, r per dot
    let count = 0;
    let grainTile: HTMLCanvasElement | null = null;
    let bg = "rgb(250,250,250)";
    let ink: [number, number, number] = [30, 30, 30];
    let warm: [number, number, number] = [16, 150, 110];
    let inkCss = "rgb(30,30,30)";

    const resolveTheme = () => {
      const cs = getComputedStyle(root);
      const bgRgb = toRgb(cs.getPropertyValue("--hwf-bg").trim(), [250, 250, 250]);
      bg = `rgb(${bgRgb.join(",")})`;
      ink = toRgb(cs.getPropertyValue("--hwf-dot").trim(), [30, 30, 30]);
      inkCss = `rgb(${ink.join(",")})`;
      warm = toRgb(cs.getPropertyValue("--hwf-warm").trim(), [16, 150, 110]);
      return cs.getPropertyValue("--hwf-font").trim() || SANS_STACK;
    };

    const layout = () => {
      const o = opts.current;
      const family = resolveTheme();
      const rect = root.getBoundingClientRect();
      w = Math.max(1, Math.round(rect.width));
      h = Math.max(1, Math.round(rect.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);

      const mask = document.createElement("canvas");
      mask.width = w;
      mask.height = h;
      const m = mask.getContext("2d", { willReadFrequently: true });
      if (!m) return;
      const word = o.wordmark || " ";
      m.font = `${o.fontWeight} 100px ${family}`;
      const fit = hwfFitSize(m.measureText(word).width, w * o.fill);
      m.font = `${o.fontWeight} ${fit}px ${family}`;
      const box = m.measureText(word);
      const cap = box.actualBoundingBoxAscent || fit * 0.72;
      const c = Math.max(0, Math.min(0.6, o.crop));
      m.fillStyle = "#000";
      m.textBaseline = "alphabetic";
      m.fillText(word, (w - box.width) / 2, h + cap * c);
      const img = m.getImageData(0, 0, w, h).data;

      const gap = Math.max(3, o.dotGap);
      const cols = Math.ceil(w / gap);
      const rows = Math.ceil(h / gap);
      const tmp: number[] = [];
      for (let gy = 0; gy < rows; gy++) {
        for (let gx = 0; gx < cols; gx++) {
          let sum = 0;
          for (let sy = 0; sy < 3; sy++) {
            for (let sx = 0; sx < 3; sx++) {
              const x = Math.min(w - 1, Math.floor(gx * gap + ((sx + 0.5) * gap) / 3));
              const y = Math.min(h - 1, Math.floor(gy * gap + ((sy + 0.5) * gap) / 3));
              sum += img[(y * w + x) * 4 + 3];
            }
          }
          const cov = sum / (9 * 255);
          if (cov < 0.06) continue;
          const hx = gx * gap + gap / 2;
          const hy = gy * gap + gap / 2;
          tmp.push(hx, hy, 0, 0, hx, hy, hwfRadius(cov, gap));
        }
      }
      dots = new Float32Array(tmp);
      count = tmp.length / 7;

      grainTile = document.createElement("canvas");
      grainTile.width = 256;
      grainTile.height = 256;
      const g = grainTile.getContext("2d");
      if (g) {
        const id = g.createImageData(256, 256);
        for (let i = 0; i < id.data.length; i += 4) {
          const v = Math.random() * 255;
          id.data[i] = id.data[i + 1] = id.data[i + 2] = v;
          id.data[i + 3] = Math.random() < 0.5 ? 0 : 255;
        }
        g.putImageData(id, 0, 0);
      }
      awake = true;
    };

    const draw = (now: number) => {
      const o = opts.current;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      const r = o.interactive && !reduced ? Math.max(0, o.radius) : 0;
      const ringAge = ring.t < 0 ? 1e9 : now - ring.t;
      const ringR = ringAge * 0.9;
      let moving = false;
      for (let i = 0; i < count; i++) {
        const j = i * 7;
        let x = dots[j];
        let y = dots[j + 1];
        let vx = dots[j + 2];
        let vy = dots[j + 3];
        const hx = dots[j + 4];
        const hy = dots[j + 5];
        if (!reduced) {
          if (ringAge < 900) {
            const dx = hx - ring.x;
            const dy = hy - ring.y;
            const d = Math.sqrt(dx * dx + dy * dy) + 0.001;
            const band = 1 - Math.min(1, Math.abs(d - ringR) / 26);
            if (band > 0) {
              const f = band * 3.2 * (1 - ringAge / 900);
              vx += (dx / d) * f;
              vy += (dy / d) * f;
            }
          }
          const s = hwfStep(x, y, vx, vy, hx, hy, px, py, r, o.push);
          x = s[0];
          y = s[1];
          vx = s[2];
          vy = s[3];
          if (Math.abs(vx) + Math.abs(vy) > 0.02 || Math.abs(x - hx) + Math.abs(y - hy) > 0.05) moving = true;
          else {
            x = hx;
            y = hy;
            vx = 0;
            vy = 0;
          }
          dots[j] = x;
          dots[j + 1] = y;
          dots[j + 2] = vx;
          dots[j + 3] = vy;
        }
        const k = hwfWarmth(x, y, hx, hy, 10);
        ctx.fillStyle =
          k > 0.02
            ? `rgb(${Math.round(ink[0] + (warm[0] - ink[0]) * k)},${Math.round(ink[1] + (warm[1] - ink[1]) * k)},${Math.round(ink[2] + (warm[2] - ink[2]) * k)})`
            : inkCss;
        ctx.beginPath();
        ctx.arc(x, y, dots[j + 6], 0, 6.2832);
        ctx.fill();
      }

      if (grainTile && o.grain > 0) {
        ctx.globalAlpha = Math.min(1, o.grain) * 0.09;
        ctx.globalCompositeOperation = "overlay";
        const pattern = ctx.createPattern(grainTile, "repeat");
        if (pattern) {
          ctx.fillStyle = pattern;
          ctx.fillRect(0, 0, w, h);
        }
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
      }
      awake = moving || ringAge < 900 || px > -1e4;
    };

    const loop = (now: number) => {
      raf = 0;
      if (!visible) return;
      draw(now);
      if (awake) raf = requestAnimationFrame(loop);
    };
    const wake = () => {
      awake = true;
      if (!raf && visible) raf = requestAnimationFrame(loop);
    };

    const toLocal = (e: PointerEvent) => {
      const b = canvas.getBoundingClientRect();
      return [e.clientX - b.left, e.clientY - b.top];
    };
    const onMove = (e: PointerEvent) => {
      if (!opts.current.interactive || e.pointerType === "touch") return;
      [px, py] = toLocal(e);
      wake();
    };
    const onLeave = () => {
      px = -1e5;
      py = -1e5;
      wake();
    };
    const onDown = (e: PointerEvent) => {
      if (!opts.current.interactive || reduced) return;
      if ((e.target as HTMLElement).closest("a,button")) return;
      const [x, y] = toLocal(e);
      ring = { x, y, t: performance.now() };
      wake();
    };
    const relayout = () => {
      layout();
      wake();
    };

    relayout();

    root.addEventListener("pointermove", onMove);
    root.addEventListener("pointerleave", onLeave);
    root.addEventListener("pointerdown", onDown);
    const ro = new ResizeObserver(relayout);
    ro.observe(root);
    const io = new IntersectionObserver((entries) => {
      visible = entries[0] ? entries[0].isIntersecting : true;
      if (visible) wake();
    });
    io.observe(root);
    // Follow the site's light/dark switch (next-themes toggles a class on <html>).
    const mo = new MutationObserver(relayout);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style", "data-theme"] });
    let alive = true;
    document.fonts?.ready.then(() => alive && relayout());

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      mo.disconnect();
      root.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerleave", onLeave);
      root.removeEventListener("pointerdown", onDown);
    };
  }, [key]);

  const toTop = () => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
  };

  const Root = (bare ? "div" : "footer") as "footer";
  return (
    <Root
      ref={rootRef}
      className={"hwf-root " + className}
      style={
        {
          height,
          "--hwf-bg": colors.background,
          "--hwf-ink": colors.ink,
          "--hwf-dot": dotColor,
          "--hwf-warm": colors.warm,
          "--hwf-muted": `color-mix(in oklab, ${colors.ink} 50%, transparent)`,
          "--hwf-line": `color-mix(in oklab, ${colors.ink} 12%, transparent)`,
          "--hwf-font": fontFamily,
          "--hwf-mono": monoFamily,
          "--hwf-cols": Math.max(1, columns.length),
        } as React.CSSProperties
      }
    >
      <style>{HWF_CSS}</style>
      <canvas ref={canvasRef} aria-hidden="true" />
      {!bare && <span className="hwf-sr">{wordmark}</span>}
      {!bare && (
      <div className="hwf-top">
        <div className="hwf-brand">
          <strong>{label}</strong>
          {meta}
        </div>
        {columns.map((col) => (
          <nav className="hwf-col" key={col.title} aria-label={col.title}>
            <h3>{col.title}</h3>
            <ul>
              {col.links.map((l) => (
                <li key={l.label}>
                  <a
                    href={l.href || "#"}
                    {...(l.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                  >
                    {l.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      )}
      {!bare && (
      <div className="hwf-rule">
        <span className="hwf-note">{note}</span>
        {backToTop ? (
          <button type="button" className="hwf-up" onClick={toTop}>
            Back to top ↑
          </button>
        ) : null}
      </div>
      )}
    </Root>
  );
}
