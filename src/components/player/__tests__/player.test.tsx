// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { CinemaPlayerShell } from "@/components/player/CinemaPlayerShell";
import { savePlaybackProgress } from "@/lib/playback/progress-store";
import type { MediaResolutionBundle, TitleDetails } from "@/types/media";

const pushMock = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
}));

vi.mock("video.js", () => ({
  default: () => ({
    src: vi.fn(),
    isDisposed: () => false,
    dispose: vi.fn(),
  }),
}));

const MOVIE_TITLE: TitleDetails = {
  id: "moviebox:5390197429792821032",
  provider: "moviebox",
  providerId: "5390197429792821032",
  subjectId: "5390197429792821032",
  detailPath: "titanic-m7a9yt0abq6",
  title: "Titanic",
  year: 1997,
  genres: ["Drama"],
  mediaType: "movie",
  hasResource: true,
  cast: [],
  seasons: [],
  keywords: [],
};

const SERIES_TITLE: TitleDetails = {
  ...MOVIE_TITLE,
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
      availableEpisodes: [1, 2, 4],
      resolutions: [480, 720],
    },
  ],
};

const BUNDLE: MediaResolutionBundle = {
  provider: "moviebox",
  subjectId: "5390197429792821032",
  detailPath: "titanic-m7a9yt0abq6",
  season: 0,
  episode: 0,
  hasResource: true,
  limited: false,
  streams: [
    {
      id: "s480",
      label: "480p",
      quality: 480,
      format: "MP4",
      codec: "h264",
      url: "https://proxy.cinemind.name.ng/api/proxy?url=480",
      isAvailable: true,
    },
    {
      id: "s720",
      label: "720p",
      quality: 720,
      format: "MP4",
      codec: "h264",
      url: "https://proxy.cinemind.name.ng/api/proxy?url=720",
      isAvailable: true,
    },
  ],
  downloads: [],
  captions: [
    {
      id: "c-en",
      languageCode: "en",
      languageLabel: "English",
      format: "srt",
      url: "https://proxy.cinemind.name.ng/api/proxy?url=sub-en",
    },
  ],
};

describe("M6 CinemaPlayerShell", () => {
  beforeEach(() => {
    localStorage.clear();
    pushMock.mockReset();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("shows only actual qualities, switches quality, and hides series drawer for movies", () => {
    render(
      <ToastProvider>
        <CinemaPlayerShell
          details={MOVIE_TITLE}
          initialBundle={BUNDLE}
          season={0}
          episode={0}
        />
      </ToastProvider>
    );

    expect(screen.queryByLabelText("Series episodes and playback controls")).toBeNull();

    fireEvent.click(screen.getByLabelText("Quality menu"));
    expect(screen.getByRole("button", { name: /480p/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /720p/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /1080p/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Auto/i })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /480p/i }));
    expect(screen.getByText("Quality switched to 480p")).toBeTruthy();
  });

  it("loads WebVTT subtitles and handles subtitle failure without crashing video", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response("WEBVTT\n\n00:00:00.000 --> 00:00:10.000\nHello Rose", {
          status: 200,
        })
      )
      .mockResolvedValueOnce(new Response("err", { status: 502 }));

    render(
      <ToastProvider>
        <CinemaPlayerShell
          details={MOVIE_TITLE}
          initialBundle={BUNDLE}
          season={0}
          episode={0}
        />
      </ToastProvider>
    );

    fireEvent.click(screen.getByLabelText("Subtitles menu"));
    fireEvent.click(screen.getByRole("button", { name: /English/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining("/api/subtitles/vtt?url="),
        expect.anything()
      );
      expect(screen.getByText("Hello Rose")).toBeTruthy();
    });

    // Adjusting offset triggers re-fetch and gracefully sets Subtitles unavailable on 502
    fireEvent.click(screen.getByLabelText("Subtitles menu"));
    fireEvent.click(screen.getByText("+0.5s"));

    await waitFor(() => {
      expect(screen.getAllByText("Subtitles unavailable").length).toBeGreaterThan(0);
    });
  });

  it("displays Resume prompt from saved progress and renders Series drawer with Autoplay Next off by default", () => {
    savePlaybackProgress({
      item: SERIES_TITLE,
      positionSeconds: 120,
      durationSeconds: 1000,
      season: 1,
      episode: 2,
    });

    render(
      <ToastProvider>
        <CinemaPlayerShell
          details={SERIES_TITLE}
          initialBundle={BUNDLE}
          season={1}
          episode={2}
        />
      </ToastProvider>
    );

    expect(screen.getByText("Resume at 2:00?")).toBeTruthy();
    expect(screen.getByLabelText("Series episodes and playback controls")).toBeTruthy();
    expect(screen.getByText("Episode 4")).toBeTruthy();
    expect(screen.queryByText("Episode 3")).toBeNull();

    const autoplayCheckbox = screen.getByLabelText("Autoplay Next") as HTMLInputElement;
    expect(autoplayCheckbox.checked).toBe(false);

    // Start Over clears prompt
    fireEvent.click(screen.getByRole("button", { name: "Start Over" }));
    expect(screen.queryByText("Resume at 2:00?")).toBeNull();
  });

  it("opens keyboard shortcuts help modal and handles media resolve fallback button", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          ...BUNDLE,
          provider: "jsmoviebox",
          fallbackUsed: true,
        }),
        { status: 200 }
      )
    );

    render(
      <ToastProvider>
        <CinemaPlayerShell
          details={MOVIE_TITLE}
          initialBundle={{ ...BUNDLE, streams: [] }}
          season={0}
          episode={0}
          initialResolveError="Primary empty"
        />
      </ToastProvider>
    );

    expect(screen.getByText("Playback Unavailable")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try Fallback Provider" }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining("/api/media/resolve?provider=jsmoviebox")
      );
      expect(screen.getByText("Fallback Active")).toBeTruthy();
    });

    fireEvent.click(screen.getByLabelText("Open keyboard shortcuts help"));
    expect(screen.getByRole("dialog", { name: "Player keyboard shortcuts" })).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Player keyboard shortcuts" })).toBeNull();
  });
});
