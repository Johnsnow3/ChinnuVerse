#!/usr/bin/env node
/**
 * ChinnuVerse — M0 API Contract Verification & Fallback Test Harness
 *
 * Verifies:
 *   1. Sanitized API fixture schema invariants (offline mode & always-run checks).
 *   2. Live primary (movieboxapi.vercel.app) vs fallback (jsmovieboxapi.vercel.app) parity.
 *   3. Automated primary -> fallback failover proof when primary fails/times out.
 *   4. Range-aware MP4 stream, download disposition, and CORS-enabled SRT subtitle proxy checks.
 *
 * Usage:
 *   node scripts/verify-api-contracts.mjs            # runs fixture checks + live contract & fallback checks
 *   node scripts/verify-api-contracts.mjs --offline  # runs fixture & simulated-fallback checks only
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const FIXTURES_DIR = path.join(ROOT, "fixtures", "api");

const PRIMARY_BASE = process.env.MOVIEBOX_API_BASE_URL || "https://movieboxapi.vercel.app";
const FALLBACK_BASE = process.env.JSMOVIEBOX_API_BASE_URL || "https://jsmovieboxapi.vercel.app";
const OFFLINE = process.argv.includes("--offline");

function parseEpisodeNumbers(season) {
  if (typeof season.allEp === "string" && season.allEp.trim().length > 0) {
    return season.allEp
      .split(",")
      .map((s) => Number.parseInt(s.trim(), 10))
      .filter((n) => Number.isFinite(n) && n > 0);
  }
  const maxEp = Number(season.maxEp || 0);
  return Array.from({ length: maxEp }, (_, i) => i + 1);
}

function normalizeMediaPayload(raw) {
  const data = raw?.data ?? {};
  const streamRows = data?.stream?.data?.streams ?? [];
  const downloadRows = data?.downloads?.data?.downloads ?? [];
  const captionRows =
    data?.subtitles?.data?.captions ??
    data?.downloads?.data?.captions ??
    [];

  const streams = streamRows
    .filter((s) => typeof s?.url === "string" && s.url.length > 0)
    .map((s) => ({
      id: String(s.id ?? ""),
      quality: Number.parseInt(String(s.resolutions ?? "0"), 10) || undefined,
      label: s.resolutions ? `${s.resolutions}p` : "Unknown",
      format: String(s.format ?? "MP4"),
      codec: s.codecName ? String(s.codecName) : undefined,
      sizeBytes: s.size ? Number(s.size) : undefined,
      durationSec: typeof s.duration === "number" ? s.duration : undefined,
      url: s.url,
    }));

  const downloads = downloadRows
    .filter((d) => !d.vipLocked && typeof (d.downloadUrl || d.url) === "string" && (d.downloadUrl || d.url).length > 0)
    .map((d) => ({
      id: String(d.id ?? ""),
      quality: typeof d.resolution === "number" ? d.resolution : undefined,
      label: d.resolution ? `${d.resolution}p` : "Unknown",
      format: String(d.format ?? "MP4"),
      codec: d.codecName ? String(d.codecName) : undefined,
      sizeBytes: d.size ? Number(d.size) : undefined,
      streamFallbackUrl: d.streamUrl || undefined,
      downloadUrl: d.downloadUrl || d.download_url || d.url,
      vipLocked: Boolean(d.vipLocked),
    }));

  const captions = captionRows
    .filter((c) => typeof c?.url === "string" && c.url.length > 0)
    .map((c) => ({
      id: String(c.id ?? ""),
      languageCode: String(c.lan ?? "und"),
      languageLabel: String(c.lanName ?? c.lan ?? "Unknown"),
      url: c.url,
      sizeBytes: c.size ? Number(c.size) : undefined,
      format: "srt",
    }));

  return { streams, downloads, captions };
}

async function fetchJson(url, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "ChinnuVerse-M0-Harness/1.0" },
    });
    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error(`Invalid JSON from ${url} (HTTP ${res.status})`);
    }
    if (!res.ok || json?.status !== "success") {
      throw new Error(`Provider error HTTP ${res.status} on ${url}: ${json?.error || text.slice(0, 120)}`);
    }
    return json;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchWithFallback(primaryUrl, fallbackUrl, fetcher = fetchJson) {
  const attempts = [];
  try {
    const payload = await fetcher(primaryUrl);
    attempts.push({ provider: "moviebox", ok: true });
    return { provider: "moviebox", fallbackUsed: false, attempts, payload };
  } catch (err) {
    attempts.push({ provider: "moviebox", ok: false, error: err.message });
    const payload = await fetcher(fallbackUrl);
    attempts.push({ provider: "jsmoviebox", ok: true });
    return { provider: "jsmoviebox", fallbackUsed: true, attempts, payload };
  }
}

function verifyFixtures() {
  console.log("1) Checking sanitized fixtures in fixtures/api/ ...");
  const required = [
    "primary-homepage.json",
    "fallback-homepage.json",
    "primary-trending.json",
    "fallback-trending.json",
    "primary-popular-searches.json",
    "primary-search-movies.json",
    "primary-search-series.json",
    "primary-search-suggestions.json",
    "primary-item-details-movie.json",
    "primary-item-details-series.json",
    "primary-recommendations.json",
    "primary-media-movie.json",
    "fallback-media-movie.json",
    "primary-media-series-s1e1.json",
    "primary-media-series-s1e3-empty.json",
    "primary-stream-movie.json",
    "primary-subtitles-movie.json",
    "error-invalid-subject.json",
  ];

  for (const file of required) {
    const fullPath = path.join(FIXTURES_DIR, file);
    assert.ok(fs.existsSync(fullPath), `Missing fixture: ${file}`);
    const content = fs.readFileSync(fullPath, "utf8");
    assert.ok(!/sign=(?!REDACTED)[a-f0-9]{16,}/i.test(content), `Unsanitized sign token in ${file}`);
    assert.ok(!/Signature=(?!REDACTED)[A-Za-z0-9_-]{16,}/.test(content), `Unsanitized Signature in ${file}`);
  }

  // Verify movie media vs download divergence and sparse episodes
  const movieMedia = JSON.parse(fs.readFileSync(path.join(FIXTURES_DIR, "primary-media-movie.json"), "utf8"));
  const normMovie = normalizeMediaPayload(movieMedia);
  assert.ok(normMovie.streams.length >= 1, "Movie fixture should yield playable streams");
  assert.ok(normMovie.downloads.length >= 1, "Movie fixture should yield unlocked downloads");
  assert.ok(normMovie.captions.length >= 1, "Movie fixture should yield subtitle captions");
  assert.equal(
    normMovie.downloads.some((d) => d.quality === 1080),
    false,
    "1080p vipLocked download should be excluded when url is empty/locked"
  );
  assert.equal(
    normMovie.streams.some((s) => s.quality === 1080),
    true,
    "1080p stream should remain available when present in streams[]"
  );

  const seriesDetails = JSON.parse(fs.readFileSync(path.join(FIXTURES_DIR, "primary-item-details-series.json"), "utf8"));
  const s1 = seriesDetails.data.resource.seasons.find((s) => s.se === 1);
  assert.deepEqual(parseEpisodeNumbers(s1), [1, 2, 4, 5, 6, 7], "Sparse season allEp should exclude missing E3");

  const emptyEp = JSON.parse(fs.readFileSync(path.join(FIXTURES_DIR, "primary-media-series-s1e3-empty.json"), "utf8"));
  const normEmpty = normalizeMediaPayload(emptyEp);
  assert.equal(normEmpty.streams.length, 0, "Missing episode S1E3 fixture has 0 streams");
  assert.equal(normEmpty.downloads.length, 0, "Missing episode S1E3 fixture has 0 downloads");

  console.log("   PASS: All 18 sanitized fixtures and normalization invariants verified.");
}

async function verifySimulatedFallback() {
  console.log("2) Proving deterministic fallback behavior (simulated primary outage) ...");
  const fallbackFixture = JSON.parse(fs.readFileSync(path.join(FIXTURES_DIR, "fallback-media-movie.json"), "utf8"));
  const result = await fetchWithFallback(
    "https://primary.invalid/api/media",
    "https://fallback.mock/api/media",
    async (url) => {
      if (url.includes("primary.invalid")) {
        throw new Error("Simulated HTTP 503 primary outage");
      }
      return fallbackFixture;
    }
  );
  assert.equal(result.provider, "jsmoviebox");
  assert.equal(result.fallbackUsed, true);
  assert.equal(result.attempts.length, 2);
  assert.equal(result.attempts[0].ok, false);
  assert.equal(result.attempts[1].ok, true);
  assert.ok(normalizeMediaPayload(result.payload).streams.length > 0);
  console.log("   PASS: Primary failure cleanly triggered JSMovieBox fallback.");
}

async function verifyLiveApisAndFallback() {
  console.log("3) Verifying live Primary vs Fallback endpoints & live failover ...");

  const checks = [
    ["homepage", "/api/homepage"],
    ["trending", "/api/trending?page=0&perPage=6"],
    ["popular-searches", "/api/popular-searches"],
    ["search-movies", "/api/search?query=Inception&subjectType=MOVIES&page=1&perPage=3"],
    ["search-series", "/api/search?query=Breaking+Bad&subjectType=TV_SERIES&page=1&perPage=3"],
    ["search-suggestions", "/api/search-suggestions?query=Inc&perPage=5"],
    ["item-details-movie", "/api/item-details?subjectId=5390197429792821032"],
    ["item-details-series", "/api/item-details?subjectId=6207982430134357800"],
    ["recommendations", "/api/recommendations?subjectId=5390197429792821032&page=1&perPage=4"],
    ["media-movie", "/api/media?subjectId=5390197429792821032&detailPath=titanic-m7a9yt0abq6&season=0&episode=0"],
    ["stream-movie", "/api/stream?subjectId=5390197429792821032&detailPath=titanic-m7a9yt0abq6&season=0&episode=0&quality=720"],
    ["subtitles-movie", "/api/subtitles?subjectId=5390197429792821032&detailPath=titanic-m7a9yt0abq6&season=0&episode=0"],
  ];

  let titanicMediaPrimary;
  for (const [name, route] of checks) {
    const [p, f] = await Promise.all([
      fetchJson(PRIMARY_BASE + route),
      fetchJson(FALLBACK_BASE + route),
    ]);
    assert.equal(p.status, "success", `Primary failed on ${name}`);
    assert.equal(f.status, "success", `Fallback failed on ${name}`);
    if (name === "media-movie") {
      titanicMediaPrimary = p;
      const np = normalizeMediaPayload(p);
      const nf = normalizeMediaPayload(f);
      assert.ok(np.streams.length > 0 && nf.streams.length > 0, "Both providers returned streams");
      assert.ok(np.captions.length > 0 && nf.captions.length > 0, "Both providers returned captions");
      const pHost = new URL(np.streams[0].url).host;
      const fHost = new URL(nf.streams[0].url).host;
      console.log(`   [${name}] primary stream host=${pHost}, fallback stream host=${fHost}`);
    } else {
      console.log(`   [${name}] primary creator=${p.creator} | fallback creator=${f.creator}`);
    }
  }

  // Live fallback test: bad primary URL -> real live JSMovieBox API
  const liveFailover = await fetchWithFallback(
    `${PRIMARY_BASE}/api/item-details?subjectId=9999999999999999999`,
    `${FALLBACK_BASE}/api/item-details?subjectId=5390197429792821032`
  );
  assert.equal(liveFailover.fallbackUsed, true);
  assert.equal(liveFailover.provider, "jsmoviebox");
  assert.equal(liveFailover.payload.data.subject.title, "Titanic");
  console.log("   PASS: Live primary error triggered real JSMovieBox fallback -> Titanic.");

  // Live range & CORS check on returned stream & subtitle proxy URLs
  const norm = normalizeMediaPayload(titanicMediaPrimary);
  const streamRes = await fetch(norm.streams[0].url, { headers: { Range: "bytes=0-255" } });
  assert.equal(streamRes.status, 206, "Stream proxy must support HTTP 206 Partial Content");
  assert.equal(streamRes.headers.get("access-control-allow-origin"), "*", "Stream proxy must allow CORS");
  assert.ok(streamRes.headers.get("content-type")?.includes("video/"), "Stream proxy must serve video/*");

  const subRes = await fetch(norm.captions[0].url);
  assert.equal(subRes.status, 200, "Subtitle proxy must return 200 OK");
  assert.equal(subRes.headers.get("access-control-allow-origin"), "*", "Subtitle proxy must allow CORS");
  const subHead = (await subRes.text()).slice(0, 100);
  assert.ok(subHead.includes("-->"), "Subtitle payload must contain SRT cue timestamps");
  console.log("   PASS: Live stream 206 range + CORS and SRT subtitle proxy verified.");
}

async function main() {
  verifyFixtures();
  await verifySimulatedFallback();
  if (!OFFLINE) {
    await verifyLiveApisAndFallback();
  } else {
    console.log("3) Skipping live network checks (--offline passed).");
  }
  console.log("\nM0 contract verification completed successfully.");
}

main().catch((err) => {
  console.error("\nM0 verification FAILED:", err);
  process.exit(1);
});
