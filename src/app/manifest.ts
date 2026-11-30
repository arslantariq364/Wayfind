import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

// Makes Wayfind installable ("Add to Home screen" / "Install app"). Opens straight to the
// dashboard (signed-out visitors are sent to login by the proxy).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: SITE.name,
    short_name: SITE.name,
    description: SITE.tagline,
    id: "/",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#16181c",
    theme_color: "#16181c",
    categories: ["education", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "For you", url: "/dashboard" },
      { name: "Saved", url: "/dashboard/saved" },
      { name: "Notifications", url: "/dashboard/notifications" },
    ],
  };
}
