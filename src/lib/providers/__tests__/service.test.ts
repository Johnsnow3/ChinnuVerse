import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MetadataTtlCache } from "../cache";
import { ProviderCircuitBreaker } from "../circuit-breaker";
import { JSMovieBoxProvider } from "../moviebox-adapter";
import { AllProvidersFailedError, MovieProviderService } from "../service";
import { clearRecentProviderEventsForTest, getRecentProviderEvents } from "@/lib/observability/logger";

function readFixtureText(name: string): string {
  return fs.readFileSync(
    path.join(process.cwd(), "fixtures", "api", name),
    "utf8"
  );
}

describe("MovieProviderService JSMovieBox-only policy, caching, and circuit breaker", () => {
  beforeEach(() => {
    clearRecentProviderEventsForTest();
  });

  it("routes strictly through JSMovieBox primary API without ever invoking MovieBox fallback", async () => {
    const jsmovieboxFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(readFixtureText("fallback-media-movie.json"), { status: 200 })
    );
    const unexpectedMovieBoxFetch = vi.fn<typeof fetch>();

    const service = new MovieProviderService({
      providers: {
        jsmoviebox: new JSMovieBoxProvider("https://jsmoviebox.test", {
          fetchImpl: jsmovieboxFetch,
        }),
        moviebox: new JSMovieBoxProvider("https://moviebox.test", {
          fetchImpl: unexpectedMovieBoxFetch,
        }),
      },
      cache: new MetadataTtlCache(),
    });

    const bundle = await service.getMediaBundle({
      subjectId: "5390197429792821032",
      detailPath: "titanic-m7a9yt0abq6",
      preferredProvider: "moviebox",
      allowFallback: true,
    });

    expect(bundle.provider).toBe("jsmoviebox");
    expect(bundle.fallbackUsed).toBe(false);
    expect(bundle.streams.length).toBeGreaterThan(0);
    expect(bundle.streams[0]?.url).toContain("proxy.fastdevelopers.in");
    expect(jsmovieboxFetch).toHaveBeenCalledTimes(1);
    expect(unexpectedMovieBoxFetch).not.toHaveBeenCalled();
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
        new Response(readFixtureText("fallback-media-movie.json"), { status: 200 })
      );
    });

    const service = new MovieProviderService({
      primary: new JSMovieBoxProvider("https://jsmoviebox.test", {
        fetchImpl: primaryFetch,
      }),
      cache: new MetadataTtlCache(),
    });

    const pop1 = await service.getPopularSearches();
    const pop2 = await service.getPopularSearches();
    expect(pop1).toEqual(pop2);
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

  it("opens JSMovieBox circuit breaker after consecutive failures without falling back to MovieBox", async () => {
    let callCount = 0;
    const jsmovieboxFetch = vi.fn<typeof fetch>(() => {
      callCount += 1;
      return Promise.reject(new Error("ECONNREFUSED"));
    });

    const breaker = new ProviderCircuitBreaker("jsmoviebox", 2, 60_000);
    const service = new MovieProviderService({
      providers: {
        jsmoviebox: new JSMovieBoxProvider("https://jsmoviebox.test", {
          fetchImpl: jsmovieboxFetch,
        }),
      },
      cache: new MetadataTtlCache(),
      breakers: {
        jsmoviebox: breaker,
      },
    });

    await expect(service.getTrending(0, 4)).rejects.toBeInstanceOf(
      AllProvidersFailedError
    );
    await expect(service.getTrending(1, 4)).rejects.toBeInstanceOf(
      AllProvidersFailedError
    );
    expect(breaker.snapshot().state).toBe("open");

    const callsBeforeOpen = callCount;
    await expect(service.getTrending(2, 4)).rejects.toBeInstanceOf(
      AllProvidersFailedError
    );
    expect(callCount).toBe(callsBeforeOpen);

    const events = getRecentProviderEvents(10);
    expect(events.some((e) => e.status === "circuit_open")).toBe(true);
  });

  it("throws AllProvidersFailedError immediately when JSMovieBox fails", async () => {
    const failFetch = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response("bad gateway", { status: 502 }))
    );

    const service = new MovieProviderService({
      primary: new JSMovieBoxProvider("https://jsmoviebox.test", {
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
      primary: new JSMovieBoxProvider("https://jsmoviebox.test", {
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

  it("ignores legacy MovieBox provider hints and executes all catalog/media methods via JSMovieBox only", async () => {
    const unexpectedMovieBoxFetch = vi.fn<typeof fetch>();
    const jsmovieboxFetch = vi.fn<typeof fetch>(() =>
      Promise.resolve(
        new Response(readFixtureText("fallback-trending.json"), { status: 200 })
      )
    );

    const service = new MovieProviderService({
      providers: {
        moviebox: new JSMovieBoxProvider("https://moviebox.test", {
          fetchImpl: unexpectedMovieBoxFetch,
        }),
        jsmoviebox: new JSMovieBoxProvider("https://jsmoviebox.test", {
          fetchImpl: jsmovieboxFetch,
        }),
      },
      cache: new MetadataTtlCache(),
    });

    const trending = await service.getTrending(0, 4);
    expect(trending.provider).toBe("jsmoviebox");
    expect(trending.fallbackUsed).toBe(false);
    expect(jsmovieboxFetch).toHaveBeenCalledTimes(1);
    expect(unexpectedMovieBoxFetch).not.toHaveBeenCalled();

    const order = await service.getPriorityOrder();
    expect(order).toEqual(["jsmoviebox"]);
  });

  it("returns empty search results cleanly when JSMovieBox responds with zero items", async () => {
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
          fetchImpl: emptySearchOkFetch,
        }),
      },
      cache: new MetadataTtlCache(),
    });

    const searchRes = await service.search({ query: "obscure-nonexistent" });
    expect(searchRes.provider).toBe("jsmoviebox");
    expect(searchRes.fallbackUsed).toBe(false);
    expect(searchRes.items).toEqual([]);
  });

  it("rejects MovieBox health probes and fails truthfully without falling back when JSMovieBox fails", async () => {
    const jsmovieboxFail = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response("upstream unavailable", { status: 500 }))
    );

    const service = new MovieProviderService({
      providers: {
        jsmoviebox: new JSMovieBoxProvider("https://jsmoviebox.test", {
          fetchImpl: jsmovieboxFail,
        }),
      },
      cache: new MetadataTtlCache(),
    });

    await expect(
      service.getMediaBundle({
        subjectId: "5390197429792821032",
        detailPath: "titanic-m7a9yt0abq6",
      })
    ).rejects.toThrow(/JSMovieBox primary API failed/i);

    await expect(service.probeProvider("moviebox")).rejects.toThrow(
      /MovieBox provider is disabled/i
    );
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
      },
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
