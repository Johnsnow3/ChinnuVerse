import type { MetadataRoute } from "next";
import { getPublicAppUrl } from "@/lib/env.public";

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = getPublicAppUrl().replace(/\/+$/, "");
  const now = new Date();
  const routes = ["/", "/discover", "/search", "/about", "/faq", "/privacy", "/terms", "/contact"];

  return routes.map((route) => ({
    url: `${baseUrl}${route}`,
    lastModified: now,
    changeFrequency: route === "/" || route === "/discover" ? "daily" : "monthly",
    priority: route === "/" ? 1 : route === "/discover" ? 0.9 : 0.6,
  }));
}
