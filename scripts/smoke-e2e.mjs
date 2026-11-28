#!/usr/bin/env node
/**
 * ChinnuVerse M10 — Production End-to-End HTTP Smoke Suite
 * Run against a live `next start` or deployed Railway URL:
 *   BASE_URL=http://127.0.0.1:3000 node scripts/smoke-e2e.mjs
 */

const BASE_URL = (process.env.BASE_URL || "http://127.0.0.1:3000").replace(/\/+$/, "");

async function checkStatus(path, opts = {}) {
  const {
    expectedStatus = 200,
    method = "GET",
    body,
    redirect = "manual",
    checkSecurityHeaders = false,
    mustContain = [],
  } = opts;

  const url = `${BASE_URL}${path}`;
  const res = await fetch(url, {
    method,
    redirect,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });

  if (res.status !== expectedStatus) {
    const text = await res.text().catch(() => "");
    throw new Error(
      `${method} ${path} expected HTTP ${expectedStatus}, got ${res.status} :: ${text.slice(0, 200)}`
    );
  }

  if (checkSecurityHeaders) {
    for (const h of [
      "x-content-type-options",
      "x-frame-options",
      "referrer-policy",
      "content-security-policy",
    ]) {
      if (!res.headers.get(h)) {
        throw new Error(`Missing security header '${h}' on ${path}`);
      }
    }
  }

  const text = await res.text();
  for (const snippet of mustContain) {
    if (!text.includes(snippet)) {
      throw new Error(`${path} missing expected content snippet: "${snippet}"`);
    }
  }

  return { res, text };
}

async function main() {
  console.log(`Running ChinnuVerse M10 smoke suite against ${BASE_URL}...`);

  // 1. Health endpoints (never expose secrets)
  const { text: healthJson } = await checkStatus("/api/health");
  const health = JSON.parse(healthJson);
  if (!health.ok || health.service !== "chinnuverse") {
    throw new Error(`/api/health returned unexpected status: ${healthJson}`);
  }
  if (healthJson.includes("service_role")) {
    throw new Error("SECURITY FAILURE: /api/health leaked service_role!");
  }
  console.log("   PASS: /api/health healthy & secret-free");

  // 2. Public & Library SSR HTML + Security Headers
  const publicPages = [
    ["/", ["ChinnuVerse"]],
    ["/discover", ["Discover"]],
    ["/search?q=Inception", ["Search"]],
    ["/movie/moviebox/5390197429792821032", ["Titanic"]],
    ["/series/moviebox/6207982430134357800", ["Breaking Bad"]],
    ["/watch/moviebox/5390197429792821032?detailPath=titanic-m7a9yt0abq6", ["Titanic"]],
    ["/watchlist", ["Watchlist"]],
    ["/watched", ["Watched History"]],
    ["/continue-watching", ["Continue Watching"]],
    ["/downloads", ["Download History"]],
    ["/auth/sign-in", ["Welcome Back"]],
    ["/auth/sign-up", ["Create Account"]],
    ["/faq", ["Frequently Asked Questions"]],
    ["/privacy", ["Privacy Policy"]],
    ["/terms", ["Terms of Service"]],
    ["/about", ["Your Cinema. Your Universe."]],
    ["/contact", ["@TheWhiteWraith"]],
  ];

  for (const [route, markers] of publicPages) {
    await checkStatus(route, {
      expectedStatus: 200,
      checkSecurityHeaders: true,
      mustContain: markers,
    });
  }
  console.log(`   PASS: ${publicPages.length} core pages returned HTTP 200 + security headers`);

  // 3. SEO & Crawlers
  await checkStatus("/robots.txt", { mustContain: ["Disallow: /admin/"] });
  await checkStatus("/sitemap.xml", { mustContain: ["<urlset"] });
  console.log("   PASS: /robots.txt & /sitemap.xml valid");

  // 4. Server-side Admin denial
  const { res: adminPageRes } = await checkStatus("/admin", { expectedStatus: 307 });
  const loc = adminPageRes.headers.get("location") || "";
  if (!loc.includes("/auth/sign-in")) {
    throw new Error(`Expected /admin redirect to /auth/sign-in, got: ${loc}`);
  }
  await checkStatus("/api/admin/overview", { expectedStatus: 401 });
  await checkStatus("/api/admin/users", { expectedStatus: 401 });
  console.log("   PASS: Admin page redirect & API HTTP 401 enforcement");

  // 5. Private library API guest rejection
  await checkStatus("/api/library/sync", { expectedStatus: 401 });
  await checkStatus("/api/profile", { expectedStatus: 401 });
  console.log("   PASS: Private library & profile APIs enforce HTTP 401 for guests");

  // 6. Live Search Suggestions, Media Resolve, SSRF Guard, and Authorized Download Prepare
  const { text: sugText } = await checkStatus("/api/catalog/suggestions?q=In&perPage=5");
  const sugJson = JSON.parse(sugText);
  if (!Array.isArray(sugJson.items)) {
    throw new Error("Suggestions API did not return items array");
  }

  const { text: resText } = await checkStatus(
    "/api/media/resolve?provider=moviebox&subjectId=5390197429792821032&detailPath=titanic-m7a9yt0abq6"
  );
  const resolved = JSON.parse(resText);
  if (!resolved.hasResource || !Array.isArray(resolved.streams) || resolved.streams.length === 0) {
    throw new Error("Media resolve failed to return playable streams for Titanic");
  }

  // SSRF / arbitrary URL rejection on /api/subtitles/vtt
  await checkStatus("/api/subtitles/vtt?url=https%3A%2F%2F127.0.0.1%2Fsecret.srt", {
    expectedStatus: 403,
  });

  // Locked download rejection (1080p locked on Titanic) + unlocked download preparation (480p)
  await checkStatus("/api/downloads/prepare", {
    method: "POST",
    expectedStatus: 404,
    body: {
      provider: "moviebox",
      subjectId: "5390197429792821032",
      detailPath: "titanic-m7a9yt0abq6",
      quality: 1080,
    },
  });

  const { text: prepText } = await checkStatus("/api/downloads/prepare", {
    method: "POST",
    expectedStatus: 200,
    body: {
      provider: "moviebox",
      subjectId: "5390197429792821032",
      detailPath: "titanic-m7a9yt0abq6",
      quality: 480,
    },
  });
  const prepJson = JSON.parse(prepText);
  if (!prepJson.authorized || !String(prepJson.filename).includes("Titanic")) {
    throw new Error(`Unexpected download prepare response: ${prepText}`);
  }
  console.log("   PASS: Live catalog, media resolver, SSRF subtitle guard & download authorization");

  console.log("\nM10 End-to-End Smoke Suite PASSED!");
}

main().catch((err) => {
  console.error("SMOKE FAILURE:", err.message || err);
  process.exit(1);
});
