import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

// Only public pages; everything under /dashboard needs an account.
export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    { url: SITE.url, lastModified: now, changeFrequency: "daily", priority: 1 },
    { url: `${SITE.url}/signup`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${SITE.url}/login`, lastModified: now, changeFrequency: "monthly", priority: 0.5 },
    { url: `${SITE.url}/bot`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
  ];
}
