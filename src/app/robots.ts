import type { MetadataRoute } from "next";
import { getPublicAppUrl } from "@/lib/env.public";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = getPublicAppUrl().replace(/\/+$/, "");
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/discover", "/search", "/about", "/faq", "/privacy", "/terms", "/contact"],
        disallow: ["/admin", "/admin/", "/api/", "/auth/", "/profile", "/profile/"],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
