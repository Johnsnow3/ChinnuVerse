import { describe, expect, it } from "vitest";
import nextConfig from "../../../../next.config";
import robots from "../../robots";
import sitemap from "../../sitemap";

describe("M10 Security Headers, CSP & SEO Metadata Routes", () => {
  it("configures strict security headers including CSP and HSTS", async () => {
    expect(nextConfig.poweredByHeader).toBe(false);
    const rules = await nextConfig.headers?.();
    expect(rules).toBeDefined();
    const globalRule = rules?.find((r) => r.source === "/(.*)");
    expect(globalRule).toBeDefined();

    const headerMap = new Map(
      (globalRule?.headers ?? []).map((h) => [h.key.toLowerCase(), h.value])
    );

    expect(headerMap.get("x-content-type-options")).toBe("nosniff");
    expect(headerMap.get("x-frame-options")).toBe("DENY");
    expect(headerMap.get("referrer-policy")).toBe(
      "strict-origin-when-cross-origin"
    );
    expect(headerMap.get("strict-transport-security")).toContain("max-age=");
    expect(headerMap.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(headerMap.get("content-security-policy")).toContain("object-src 'none'");
  });

  it("blocks admin, auth, profile, and api paths in robots.txt and exposes clean sitemap", () => {
    const robotsData = robots();
    const rule = Array.isArray(robotsData.rules)
      ? robotsData.rules[0]
      : robotsData.rules;
    expect(rule?.disallow).toEqual(
      expect.arrayContaining(["/admin/", "/api/", "/auth/", "/profile/"])
    );

    const map = sitemap();
    expect(map.some((entry) => entry.url.endsWith("/"))).toBe(true);
    expect(map.some((entry) => entry.url.endsWith("/discover"))).toBe(true);
    expect(map.some((entry) => entry.url.endsWith("/faq"))).toBe(true);
  });
});
