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
      priorityResolver: () => "moviebox",
      cache: new MetadataTtlCache(),
    });

    const bundle = await service.getMediaBundle({
      subjectId: "5390197429792821032",
      detailPath: "titanic-m7a9yt0abq6",
      allowFallback: true,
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
      priorityResolver: () => "moviebox",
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
      priorityResolver: () => "moviebox",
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

  it("aggregates latest SFW Indian movies sorted newest-first and filters adult/erotic entries", async () => {
    const mockFetch = vi.fn<typeof fetch>((input) => {
      const url = String(input);
      if (url.includes("/api/search")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              status: "success",
              data: {
                pager: { page: "1", perPage: 24, totalCount: 5, hasMore: false },
                items: [
                  {
                    subjectId: "ind-1",
                    subjectType: 1,
                    title: "Spam Film",
                    genre: "Erotic,Hot,Romance",
                    countryName: "India",
                    releaseDate: "2026-11-20",
                    hasResource: true,
                  },
                  {
                    subjectId: "ind-2",
                    subjectType: 1,
                    title: "Latest Action Hit",
                    genre: "Action,Drama",
                    countryName: "India",
                    releaseDate: "2026-11-15",
                    imdbRatingValue: "8.2",
                    hasResource: true,
                  },
                  {
                    subjectId: "ind-2b",
                    subjectType: 1,
                    title: "Latest Action Hit [Hindi]",
                    genre: "Action,Drama",
                    countryName: "India",
                    releaseDate: "2026-11-15",
                    imdbRatingValue: "7.5",
                    hasResource: true,
                  },
                  {
                    subjectId: "ind-3",
                    subjectType: 2,
                    title: "Indian Series Should Skip",
                    genre: "Drama",
                    countryName: "India",
                    releaseDate: "2026-11-22",
                    hasResource: true,
                  },
                  {
                    subjectId: "us-1",
                    subjectType: 1,
                    title: "Hollywood Film",
                    genre: "Action",
                    countryName: "United States",
                    releaseDate: "2026-11-25",
                    hasResource: true,
                  },
                  {
                    subjectId: "ind-4",
                    subjectType: 1,
                    title: "Earlier Indian Hit",
                    genre: "Thriller",
                    countryName: "India",
                    releaseDate: "2025-08-01",
                    hasResource: true,
                  },
                ],
              },
            }),
            { status: 200 }
          )
        );
      }
      if (url.includes("/api/homepage")) {
        return Promise.resolve(
          new Response(readFixtureText("primary-homepage.json"), { status: 200 })
        );
      }
      return Promise.resolve(
        new Response(readFixtureText("primary-trending.json"), { status: 200 })
      );
    });

    const service = new MovieProviderService({
      primary: new MovieBoxProvider("https://primary.test", {
        fetchImpl: mockFetch,
      }),
      fallback: new JSMovieBoxProvider("https://fallback.test", {
        fetchImpl: mockFetch,
      }),
      cache: new MetadataTtlCache(),
    });

    const res = await service.getLatestIndianMovies(1, 24);
    expect(res.items.map((x) => x.title)).toEqual([
      "Latest Action Hit",
      "Earlier Indian Hit",
    ]);
  });

  it("uses JSMovieBox as default Primary and falls back to MovieBox when JSMovieBox fails", async () => {
    const callOrder: string[] = [];
    const movieboxFetch = vi.fn<typeof fetch>(() => {
      callOrder.push("moviebox");
      return Promise.resolve(
        new Response(readFixtureText("primary-media-movie.json"), { status: 200 })
      );
    });
    const jsmovieboxFetch = vi.fn<typeof fetch>(() => {
      callOrder.push("jsmoviebox");
      return Promise.resolve(
        new Response("<!doctype html><html>502</html>", {
          status: 502,
          headers: { "Content-Type": "text/html" },
        })
      );
    });

    const service = new MovieProviderService({
      providers: {
        moviebox: new MovieBoxProvider("https://moviebox.test", {
          fetchImpl: movieboxFetch,
        }),
        jsmoviebox: new JSMovieBoxProvider("https://jsmoviebox.test", {
          fetchImpl: jsmovieboxFetch,
        }),
      },
      cache: new MetadataTtlCache(),
    });

    const bundle = await service.getMediaBundle({
      subjectId: "5390197429792821032",
      detailPath: "titanic-m7a9yt0abq6",
      allowFallback: true,
    });

    expect(callOrder[0]).toBe("jsmoviebox");
    expect(callOrder[callOrder.length - 1]).toBe("moviebox");
    expect(jsmovieboxFetch).toHaveBeenCalled();
    expect(movieboxFetch).toHaveBeenCalledTimes(1);
    expect(bundle.provider).toBe("moviebox");
    expect(bundle.fallbackUsed).toBe(true);
  });

  it("dynamically routes requests according to live priority updates and isolates cache keys by priority", async () => {
    let activePrimary: "jsmoviebox" | "moviebox" = "jsmoviebox";
    const movieboxFetch = vi.fn<typeof fetch>(() =>
      Promise.resolve(
        new Response(readFixtureText("primary-trending.json"), { status: 200 })
      )
    );
    const jsmovieboxFetch = vi.fn<typeof fetch>(() =>
      Promise.resolve(
        new Response(readFixtureText("fallback-trending.json"), { status: 200 })
      )
    );

    const service = new MovieProviderService({
      providers: {
        moviebox: new MovieBoxProvider("https://moviebox.test", {
          fetchImpl: movieboxFetch,
        }),
        jsmoviebox: new JSMovieBoxProvider("https://jsmoviebox.test", {
          fetchImpl: jsmovieboxFetch,
        }),
      },
      priorityResolver: () => activePrimary,
      cache: new MetadataTtlCache(),
    });

    const first = await service.getTrending(0, 4);
    expect(first.provider).toBe("jsmoviebox");
    expect(jsmovieboxFetch).toHaveBeenCalledTimes(1);
    expect(movieboxFetch).toHaveBeenCalledTimes(0);

    // Switch priority dynamically without restarting or constructing a new service
    activePrimary = "moviebox";
    const second = await service.getTrending(0, 4);
    expect(second.provider).toBe("moviebox");
    expect(movieboxFetch).toHaveBeenCalledTimes(1);
  });

  it("handles HTTP 429 rate limits and non-JSON payloads cleanly via fallback, while returning empty search results without failing", async () => {
    const rateLimitedOrBrokenFetch = vi.fn<typeof fetch>(() =>
      Promise.resolve(
        new Response("Too Many Requests", { status: 429 })
      )
    );
    const emptySearchOkFetch = vi.fn<typeof fetch>(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            status: "success",
            data: {
              pager: { page: "1", perPage: 18, totalCount: 0, hasMore: false },
              items: [],
            },
          }),
          { status: 200 }
        )
      )
    );

    const service = new MovieProviderService({
      providers: {
        jsmoviebox: new JSMovieBoxProvider("https://jsmoviebox.test", {
          fetchImpl: rateLimitedOrBrokenFetch,
        }),
        moviebox: new MovieBoxProvider("https://moviebox.test", {
          fetchImpl: emptySearchOkFetch,
        }),
      },
      priorityResolver: () => "jsmoviebox",
      cache: new MetadataTtlCache(),
    });

    const searchRes = await service.search({ query: "obscure-nonexistent" });
    expect(searchRes.provider).toBe("moviebox");
    expect(searchRes.fallbackUsed).toBe(true);
    expect(searchRes.items).toEqual([]);
  });

  it("enforces primary-only media resolution by default without silently falling back to secondary", async () => {
    const jsmovieboxFail = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response("upstream unavailable", { status: 500 }))
    );
    const movieboxOk = vi.fn<typeof fetch>(() =>
      Promise.resolve(
        new Response(readFixtureText("primary-media-movie.json"), { status: 200 })
      )
    );

    const service = new MovieProviderService({
      providers: {
        jsmoviebox: new JSMovieBoxProvider("https://jsmoviebox.test", {
          fetchImpl: jsmovieboxFail,
        }),
        moviebox: new MovieBoxProvider("https://moviebox.test", {
          fetchImpl: movieboxOk,
        }),
      },
      priorityResolver: () => "jsmoviebox",
      cache: new MetadataTtlCache(),
    });

    await expect(
      service.getMediaBundle({
        subjectId: "5390197429792821032",
        detailPath: "titanic-m7a9yt0abq6",
      })
    ).rejects.toThrow(/Primary provider \(jsmoviebox\) failed/i);

    expect(movieboxOk).not.toHaveBeenCalled();
  });

  it("prioritizes live trending Indian movies across languages, extracts verified languageLabel, and blocks untagged adult titles", async () => {
    const mockFetch = vi.fn<typeof fetch>((input) => {
      const url = String(input);
      if (url.includes("/api/trending")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              status: "success",
              data: {
                subjectList: [
                  {
                    subjectId: "tr-india-1",
                    subjectType: 1,
                    title: "Anakapalli [Telugu]",
                    genre: "Action,Drama",
                    countryName: "India",
                    releaseDate: "2026-08-07",
                    imdbRatingValue: "7.8",
                    hasResource: true,
                  },
                  {
                    subjectId: "tr-adult-1",
                    subjectType: 1,
                    title: "Wife Swap India",
                    genre: "Drama",
                    countryName: "India",
                    releaseDate: "2026-10-01",
                    hasResource: true,
                  },
                ],
              },
            }),
            { status: 200 }
          )
        );
      }
      if (url.includes("/api/search")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              status: "success",
              data: {
                pager: { page: "1", perPage: 20, totalCount: 2, hasMore: false },
                items: [
                  {
                    subjectId: "sr-india-1",
                    subjectType: 1,
                    title: "Raayan [Tamil]",
                    genre: "Action",
                    countryName: "India",
                    releaseDate: "2026-09-01",
                    hasResource: true,
                  },
                  {
                    subjectId: "sr-adult-1",
                    subjectType: 1,
                    title: "Horny Neighbor",
                    genre: "Comedy",
                    countryName: "India",
                    releaseDate: "2026-11-01",
                    hasResource: true,
                  },
                ],
              },
            }),
            { status: 200 }
          )
        );
      }
      return Promise.resolve(
        new Response(readFixtureText("primary-homepage.json"), { status: 200 })
      );
    });

    const service = new MovieProviderService({
      providers: {
        jsmoviebox: new JSMovieBoxProvider("https://jsmoviebox.test", {
          fetchImpl: mockFetch,
        }),
        moviebox: new MovieBoxProvider("https://moviebox.test", {
          fetchImpl: mockFetch,
        }),
      },
      priorityResolver: () => "jsmoviebox",
      cache: new MetadataTtlCache(),
    });

    const daily = await service.getDailyTrendingIndianMovies(1, 24);
    expect(daily.items.map((i) => i.title)).toEqual([
      "Anakapalli [Telugu]",
      "Raayan [Tamil]",
    ]);
    expect(daily.items[0]?.languageLabel).toBe("Telugu");
    expect(daily.items[1]?.languageLabel).toBe("Tamil");
  });
});
