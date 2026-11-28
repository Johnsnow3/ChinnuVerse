// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { GuestLibraryProvider } from "@/components/providers/GuestLibraryProvider";
import { TitleDetailHero } from "@/components/detail/TitleDetailHero";
import { SeriesSeasonsPanel } from "@/components/detail/SeriesSeasonsPanel";
import { MovieMediaAvailability } from "@/components/detail/MovieMediaAvailability";
import { GUEST_PROGRESS_KEY } from "@/components/home/PersonalHomeRails";
import type { MediaResolutionBundle, TitleDetails } from "@/types/media";

const MOVIE_DETAILS: TitleDetails = {
  id: "moviebox:5390197429792821032",
  provider: "moviebox",
  providerId: "5390197429792821032",
  subjectId: "5390197429792821032",
  detailPath: "titanic-m7a9yt0abq6",
  title: "Titanic",
  posterUrl: "https://pbcdnw.aoneroom.com/image/titanic.jpg",
  backdropUrl: "https://pbcdnw.aoneroom.com/image/titanic-bg.jpg",
  year: 1997,
  rating: 8.0,
  ratingCount: 1377178,
  durationSeconds: 11640,
  genres: ["Drama", "Romance"],
  country: "United States",
  mediaType: "movie",
  overview: "A seventeen-year-old aristocrat falls in love aboard Titanic.",
  hasResource: true,
  subtitleLanguages: ["English", "Español", "Français"],
  cast: [
    {
      staffId: "1",
      name: "James Cameron",
      role: "Director",
      staffType: 2,
    },
  ],
  seasons: [],
  trailerUrl: "https://macdn.aoneroom.com/media/trailer.mp4",
  keywords: ["titanic"],
};

const SERIES_DETAILS: TitleDetails = {
  ...MOVIE_DETAILS,
  id: "moviebox:6207982430134357800",
  providerId: "6207982430134357800",
  subjectId: "6207982430134357800",
  detailPath: "breaking-bad-ej6Bp0MCAo7",
  title: "Breaking Bad",
  mediaType: "series",
  seasons: [
    {
      seasonNumber: 1,
      maxEpisodes: 7,
      availableEpisodes: [1, 2, 4, 5, 6, 7],
      resolutions: [360, 480, 720, 1080],
    },
    {
      seasonNumber: 2,
      maxEpisodes: 2,
      availableEpisodes: [1, 2],
      resolutions: [720, 1080],
    },
  ],
};

const MEDIA_BUNDLE: MediaResolutionBundle = {
  provider: "moviebox",
  subjectId: "5390197429792821032",
  detailPath: "titanic-m7a9yt0abq6",
  season: 0,
  episode: 0,
  hasResource: true,
  limited: false,
  streams: [
    {
      id: "s1",
      label: "480p",
      quality: 480,
      format: "MP4",
      codec: "h264",
      url: "https://proxy.cinemind.name.ng/api/proxy?url=test",
      isAvailable: true,
    },
    {
      id: "s2",
      label: "1080p",
      quality: 1080,
      format: "MP4",
      codec: "h264",
      url: "https://proxy.cinemind.name.ng/api/proxy?url=test2",
      isAvailable: true,
    },
  ],
  downloads: [
    {
      id: "d1",
      label: "480p",
      quality: 480,
      format: "MP4",
      codec: "h264",
      sizeBytes: 874_797_261,
      url: "https://proxy.cinemind.name.ng/api/proxy-download?url=test",
      vipLocked: false,
      isAvailable: true,
    },
  ],
  captions: [
    {
      id: "c1",
      languageCode: "en",
      languageLabel: "English",
      format: "srt",
      url: "https://proxy.cinemind.name.ng/api/proxy?url=sub",
    },
  ],
};

describe("M5 Movie & Series Details", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders TitleDetailHero actions, watched toggle, watchlist toggle, and trailer dialog", () => {
    render(
      <ToastProvider>
        <GuestLibraryProvider>
          <TitleDetailHero details={MOVIE_DETAILS} playable />
        </GuestLibraryProvider>
      </ToastProvider>
    );

    expect(screen.getByRole("heading", { name: "Titanic" })).toBeTruthy();
    expect(screen.getByText("3h 14m")).toBeTruthy();

    const watchLink = screen.getByRole("link", { name: /Watch Now/i });
    expect(watchLink.getAttribute("href")).toBe(
      "/watch/moviebox/5390197429792821032?detailPath=titanic-m7a9yt0abq6"
    );

    fireEvent.click(screen.getByRole("button", { name: /Add to Watchlist/i }));
    expect(screen.getByRole("button", { name: /In Watchlist/i })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Mark Watched/i }));
    expect(screen.getByRole("button", { name: /Watched/i })).toBeTruthy();
    expect(localStorage.getItem("chinnuverse_watched_v1")).toContain("Titanic");

    fireEvent.click(screen.getByRole("button", { name: /Watch Trailer/i }));
    expect(screen.getByRole("dialog", { name: /Titanic trailer/i })).toBeTruthy();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: /Titanic trailer/i })).toBeNull();
  });

  it("disables playback CTA cleanly when title has no authorized source", () => {
    render(
      <ToastProvider>
        <GuestLibraryProvider>
          <TitleDetailHero
            details={{ ...MOVIE_DETAILS, hasResource: false }}
            playable={false}
          />
        </GuestLibraryProvider>
      </ToastProvider>
    );

    const btn = screen.getByRole("button", { name: /Source Unavailable/i });
    expect(btn.hasAttribute("disabled")).toBe(true);
  });

  it("renders sparse-aware SeriesSeasonsPanel without fabricating missing Episode 3", () => {
    localStorage.setItem(
      GUEST_PROGRESS_KEY,
      JSON.stringify([
        {
          key: "moviebox:6207982430134357800:s1:e2",
          item: SERIES_DETAILS,
          positionSeconds: 900,
          durationSeconds: 1800,
          season: 1,
          episode: 2,
          updatedAt: "2026-11-28T11:00:00Z",
        },
      ])
    );

    render(
      <ToastProvider>
        <GuestLibraryProvider>
          <SeriesSeasonsPanel
            provider="moviebox"
            subjectId={SERIES_DETAILS.subjectId}
            detailPath={SERIES_DETAILS.detailPath}
            seasons={SERIES_DETAILS.seasons}
          />
        </GuestLibraryProvider>
      </ToastProvider>
    );

    expect(screen.getByText("Season 1 · Episode 1")).toBeTruthy();
    expect(screen.getByText("Season 1 · Episode 2")).toBeTruthy();
    expect(screen.queryByText("Season 1 · Episode 3")).toBeNull();
    expect(screen.getByText("Season 1 · Episode 4")).toBeTruthy();
    expect(screen.getByText("50%")).toBeTruthy();
    expect(screen.getByText(/6 verified playable episodes out of 7/i)).toBeTruthy();

    // Switch to Season 2
    fireEvent.click(screen.getByRole("tab", { name: "Season 2" }));
    expect(screen.getByText("Season 2 · Episode 1")).toBeTruthy();
    expect(screen.queryByText("Season 1 · Episode 4")).toBeNull();
  });

  it("renders MovieMediaAvailability variants accurately", () => {
    render(
      <ToastProvider>
        <MovieMediaAvailability item={MOVIE_DETAILS} bundle={MEDIA_BUNDLE} />
      </ToastProvider>
    );

    expect(screen.getByText("1080p")).toBeTruthy();
    expect(screen.getByText(/480p · 834 MB/)).toBeTruthy();
    expect(screen.getByText(/1 subtitle tracks verified/)).toBeTruthy();
  });
});
