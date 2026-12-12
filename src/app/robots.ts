import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// Don't list private pages here: this file is public. The admin page hides itself instead.
// /api/ stays open: pages load their content from it, so Google needs it to see them
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/profile", "/reset-password"] },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
