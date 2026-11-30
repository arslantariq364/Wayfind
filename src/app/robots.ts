import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

// Public marketing pages are crawlable; signed-in areas and APIs are not.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/dashboard", "/onboarding", "/api/", "/auth/"],
    },
    sitemap: `${SITE.url}/sitemap.xml`,
    host: SITE.url,
  };
}
