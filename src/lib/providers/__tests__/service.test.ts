import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MetadataTtlCache } from "../cache";
import { ProviderCircuitBreaker } from "../circuit-breaker";
import { JSMovieBoxProvider, MovieBoxProvider } from "../moviebox-adapter";
import { AllProvidersFailedError, MovieProviderService } from "../service";
import { clearRecentProviderEventsForTest, getRecentProviderEvents } from "@/lib/observability/logger";

function readFixtureText(name: string): string {
  return fs.readFileSync(
    path.join(process.cwd(), "fixtures", "api", name),
    "utf8"
  );
}

describe("MovieProviderService fallback, caching, and circuit breaker", () => {
  beforeEach(() => {
    clearRecentProviderEventsForTest();
  });

  it("falls back to jsmoviebox when primary returns HTTP 500 or malformed JSON", async () => {
    const primaryFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ status: "error", error: "upstream 500" }), {
        status: 500,
      })
    );
    const fallbackFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(readFixtureText("fallback-media-movie.json"), { status: 200 })
    );

    const service = new MovieProviderService({
      primary: new MovieBoxProvider("https://primary.test", {
        fetchImpl: primaryFetch,
      }),
      fallback: new JSMovieBoxProvider("https://fallback.test", {
        fetchImpl: fallbackFetch,
      }),
      cache: new MetadataTtlCache(),
    });

    const bundle = await service.getMediaBundle({
      subjectId: "5390197429792821032",
      detailPath: "titanic-m7a9yt0abq6",
    });

    expect(bundle.provider).toBe("jsmoviebox");
    expect(bundle.fallbackUsed).toBe(true);
    expect(bundle.streams.length).toBeGreaterThan(0);
    expect(bundle.streams[0]?.url).toContain("proxy.fastdevelopers.in");
  });

  it("caches metadata requests but NEVER caches expiring media bundles", async () => {
    const primaryFetch = vi.fn<typeof fetch>((input) => {
      const url = String(input);
      if (url.includes("/api/popular-searches")) {
        return Promise.resolve(
          new Response(readFixtureText("primary-popular-searches.json"), {
            status: 200,
          })
        );
      }
      return Promise.resolve(
        new Response(readFixtureText("primary-media-movie.json"), { status: 200 })
      );
    });

    const service = new MovieProviderService({
      primary: new MovieBoxProvider("https://primary.test", {
        fetchImpl: primaryFetch,
      }),
      fallback: new JSMovieBoxProvider("https://fallback.test", {
        fetchImpl: primaryFetch,
      }),
      cache: new MetadataTtlCache(),
    });

    const pop1 = await service.getPopularSearches();
    const pop2 = await service.getPopularSearches();
    expect(pop1).toEqual(pop2);
    // Only 1 upstream call for popular searches due to TTL cache
    const popCalls = primaryFetch.mock.calls.filter(([u]) =>
      String(u).includes("/api/popular-searches")
    );
    expect(popCalls.length).toBe(1);

    await service.getMediaBundle({
      subjectId: "5390197429792821032",
      detailPath: "titanic-m7a9yt0abq6",
    });
    await service.getMediaBundle({
      subjectId: "5390197429792821032",
      detailPath: "titanic-m7a9yt0abq6",
    });
    const mediaCalls = primaryFetch.mock.calls.filter(([u]) =>
      String(u).includes("/api/media")
    );
    expect(mediaCalls.length).toBe(2);
  });

  it("opens primary circuit breaker after consecutive failures and skips primary until cooldown", async () => {
    let primaryCount = 0;
    const primaryFetch = vi.fn<typeof fetch>(() => {
      primaryCount += 1;
      return Promise.reject(new Error("ECONNREFUSED"));
    });
    const fallbackFetch = vi.fn<typeof fetch>(() =>
      Promise.resolve(
        new Response(readFixtureText("fallback-trending.json"), { status: 200 })
      )
    );

    const primaryBreaker = new ProviderCircuitBreaker("moviebox", 2, 60_000);
    const service = new MovieProviderService({
      primary: new MovieBoxProvider("https://primary.test", {
        fetchImpl: primaryFetch,
      }),
      fallback: new JSMovieBoxProvider("https://fallback.test", {
        fetchImpl: fallbackFetch,
      }),
      cache: new MetadataTtlCache(),
      breakers: {
        moviebox: primaryBreaker,
        jsmoviebox: new ProviderCircuitBreaker("jsmoviebox", 3, 60_000),
      },
    });

    await service.getTrending(0, 4);
    await service.getTrending(1, 4);
    expect(primaryBreaker.snapshot().state).toBe("open");

    const callsBeforeOpen = primaryCount;
    await service.getTrending(2, 4);
    // Primary was skipped while circuit is open
    expect(primaryCount).toBe(callsBeforeOpen);

    const events = getRecentProviderEvents(10);
    expect(events.some((e) => e.status === "circuit_open")).toBe(true);
  });

  it("throws AllProvidersFailedError when both primary and fallback fail", async () => {
    const failFetch = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response("bad gateway", { status: 502 }))
    );

    const service = new MovieProviderService({
      primary: new MovieBoxProvider("https://primary.test", {
        fetchImpl: failFetch,
      }),
      fallback: new JSMovieBoxProvider("https://fallback.test", {
        fetchImpl: failFetch,
      }),
      cache: new MetadataTtlCache(),
    });

    await expect(service.getPopularSearches()).rejects.toBeInstanceOf(
      AllProvidersFailedError
    );
  });
});
