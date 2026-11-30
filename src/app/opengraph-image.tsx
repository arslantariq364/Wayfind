import { ImageResponse } from "next/og";
import { SITE } from "@/lib/site";

// Link-preview card (WhatsApp, LinkedIn, X, Slack...). Rendered once at build time.
export const alt = `${SITE.name}: every opportunity that fits you`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const CATS = ["Internships", "Jobs", "Hackathons", "Scholarships", "Research", "Courses", "Contests", "Events"];

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 80px",
          background: "radial-gradient(90% 80% at 80% 0%, #0f4d43 0%, #101317 60%)",
          color: "#f3f5f7",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: 16,
              background: "#2fb59c",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 34,
              fontWeight: 700,
              color: "#08201c",
            }}
          >
            W
          </div>
          <div style={{ fontSize: 34, fontWeight: 600, letterSpacing: -0.5 }}>{SITE.name}</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          <div style={{ fontSize: 76, fontWeight: 700, letterSpacing: -2.5, lineHeight: 1.02 }}>
            Find it once. Never miss it again.
          </div>
          <div style={{ fontSize: 30, color: "#aab4bf", lineHeight: 1.35, maxWidth: 940 }}>
            Opportunities from 50+ sources, matched to your resume.
          </div>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
          {CATS.map((c) => (
            <div
              key={c}
              style={{
                display: "flex",
                padding: "10px 20px",
                borderRadius: 999,
                border: "1px solid rgba(255,255,255,0.14)",
                background: "rgba(255,255,255,0.05)",
                fontSize: 22,
                color: "#d6dde4",
              }}
            >
              {c}
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
