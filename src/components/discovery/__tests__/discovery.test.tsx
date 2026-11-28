// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { GuestLibraryProvider } from "@/components/providers/GuestLibraryProvider";
import {
  ContinueWatchingRail,
  GUEST_PROGRESS_KEY,
} from "@/components/home/PersonalHomeRails";
import { CommandSearchModal } from "@/components/layout/CommandSearchModal";
import { SearchCatalogClient } from "@/components/discovery/SearchCatalogClient";
import { DiscoverCatalogClient } from "@/components/discovery/DiscoverCatalogClient";
import type { MovieCard } from "@/types/media";

const replaceMock = vi.fn();
const pushMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: replaceMock, push: pushMock }),
  usePathname: () => "/discover",
  useSearchParams: () => new URLSearchParams(),
}));

const MOVIE_A: MovieCard = {
  id: "moviebox:1",
  provider: "moviebox",
  providerId: "1",
  subjectId: "1",
  detailPath: "inception-1",
  title: "Inception",
  posterUrl: "https://pbcdnw.aoneroom.com/image/inception.jpg",
  year: 2010,
  rating: 8.8,
  genres: ["Action", "Sci-Fi"],
  country: "United States",
  mediaType: "movie",
  hasResource: true,
};

const SERIES_B: MovieCard = {
  id: "moviebox:2",
  provider: "moviebox",
  providerId: "2",
  subjectId: "2",
  detailPath: "breaking-bad-2",
  title: "Breaking Bad",
  posterUrl: "https://pbcdnw.aoneroom.com/image/bb.jpg",
  year: 2008,
  rating: 9.5,
  genres: ["Crime", "Drama"],
  country: "United States",
  mediaType: "series",
  hasResource: true,
};

describe("M4 Discovery & Home", () => {
  beforeEach(() => {
    localStorage.clear();
    replaceMock.mockReset();
    pushMock.mockReset();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("hides ContinueWatchingRail when empty and renders progress bar when guest history exists", () => {
    render(
      <ToastProvider>
        <GuestLibraryProvider>
          <ContinueWatchingRail />
        </GuestLibraryProvider>
      </ToastProvider>
    );
    expect(screen.queryByText("Continue Watching")).toBeNull();

    cleanup();
    localStorage.setItem(
      GUEST_PROGRESS_KEY,
      JSON.stringify([
        {
          key: "moviebox:1:s0:e0",
          item: MOVIE_A,
          positionSeconds: 900,
          durationSeconds: 1800,
          updatedAt: "2026-11-28T10:00:00Z",
        },
      ])
    );

    render(
      <ToastProvider>
        <GuestLibraryProvider>
          <ContinueWatchingRail />
        </GuestLibraryProvider>
      </ToastProvider>
    );
    expect(screen.getByText("Continue Watching")).toBeTruthy();
    expect(screen.getByLabelText("50% watched")).toBeTruthy();
  });

  it("fetches debounced live suggestions inside CommandSearchModal", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          items: [{ word: "Inception", subject: MOVIE_A }],
        }),
        { status: 200 }
      )
    );

    render(
      <ToastProvider>
        <GuestLibraryProvider>
          <CommandSearchModal open onClose={() => {}} />
        </GuestLibraryProvider>
      </ToastProvider>
    );

    const input = screen.getByLabelText("Search movies and TV series");
    fireEvent.change(input, { target: { value: "Inc" } });

    await waitFor(
      () => {
        expect(fetchSpy).toHaveBeenCalledWith(
          expect.stringContaining("/api/catalog/suggestions?q=Inc"),
          expect.anything()
        );
      },
      { timeout: 1500 }
    );
  });

  it("handles SearchCatalogClient pagination, empty state, and retryable error recovery", async () => {
    let darkCallCount = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/api/catalog/suggestions")) {
        return Promise.resolve(
          new Response(JSON.stringify({ items: [] }), { status: 200 })
        );
      }
      if (url.includes("page=2")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              provider: "moviebox",
              fallbackUsed: false,
              query: "Inception",
              page: 2,
              perPage: 18,
              hasMore: false,
              totalCount: 2,
              items: [SERIES_B],
            }),
            { status: 200 }
          )
        );
      }
      if (url.includes("q=Dark")) {
        darkCallCount += 1;
        if (darkCallCount === 1) {
          return Promise.resolve(
            new Response(JSON.stringify({ error: "Upstream fail" }), {
              status: 502,
            })
          );
        }
        return Promise.resolve(
          new Response(
            JSON.stringify({
              provider: "moviebox",
              fallbackUsed: false,
              query: "Dark",
              page: 1,
              perPage: 18,
              hasMore: false,
              totalCount: 0,
              items: [],
            }),
            { status: 200 }
          )
        );
      }
      return Promise.resolve(new Response("{}", { status: 404 }));
    });

    render(
      <ToastProvider>
        <GuestLibraryProvider>
          <SearchCatalogClient
            initialQuery="Inception"
            initialType="ALL"
            initialResults={{
              provider: "moviebox",
              fallbackUsed: false,
              query: "Inception",
              page: 1,
              perPage: 18,
              hasMore: true,
              totalCount: 2,
              items: [MOVIE_A],
            }}
            popularSearches={["Titanic", "Interstellar"]}
          />
        </GuestLibraryProvider>
      </ToastProvider>
    );

    expect(screen.getByRole("heading", { name: "Inception" })).toBeTruthy();
    fireEvent.click(screen.getByText("Load More Results"));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Breaking Bad" })).toBeTruthy();
    });

    const searchInput = screen.getByLabelText("Search movies and TV shows");
    await act(async () => {
      fireEvent.change(searchInput, { target: { value: "Dark" } });
    });

    await waitFor(() => {
      expect(screen.getByText("Could not search catalog")).toBeTruthy();
    });

    fireEvent.click(screen.getByText("Retry"));
    await waitFor(() => {
      expect(screen.getByText(/No matches found for "Dark"/)).toBeTruthy();
    });
  });

  it("filters DiscoverCatalogClient and loads more trending items", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          items: [SERIES_B],
          page: 0,
          hasMore: false,
          availableGenres: ["Crime", "Drama"],
          availableCountries: ["United States"],
        }),
        { status: 200 }
      )
    );

    render(
      <ToastProvider>
        <GuestLibraryProvider>
          <DiscoverCatalogClient
            initialFilters={{
              view: "all",
              type: "all",
              genre: "",
              country: "",
              section: "",
              sort: "featured",
            }}
            initialItems={[MOVIE_A]}
            initialHasMore
            availableGenres={["Action", "Sci-Fi"]}
            availableCountries={["United States"]}
            sections={["Popular Movie"]}
          />
        </GuestLibraryProvider>
      </ToastProvider>
    );

    expect(screen.getByRole("heading", { name: "Inception" })).toBeTruthy();
    fireEvent.click(screen.getByText("TV Series"));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining("/api/catalog/discover?"),
        expect.anything()
      );
      expect(screen.getByRole("heading", { name: "Breaking Bad" })).toBeTruthy();
    });
  });
});
