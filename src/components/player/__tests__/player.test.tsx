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

function defineVideoProp<T>(el: HTMLVideoElement, key: string, value: T) {
  Object.defineProperty(el, key, {
    configurable: true,
    writable: true,
    value,
  });
}

describe("CinemaPlayerShell Netflix-Level Playback Suite", () => {
  beforeEach(() => {
    localStorage.clear();
    pushMock.mockReset();
    vi.restoreAllMocks();
    document.documentElement.style.overflow = "";
    document.body.style.overflow = "";
  });

  afterEach(() => {
    cleanup();
    document.documentElement.style.overflow = "";
    document.body.style.overflow = "";
  });

  it("renders native full-bleed <video> with object-contain, updates aspect/duration on metadata & durationchange, and avoids 0:00 / 0:00", async () => {
    const { container } = render(
      <ToastProvider>
        <CinemaPlayerShell
          details={MOVIE_TITLE}
          initialBundle={BUNDLE}
          season={0}
          episode={0}
        />
      </ToastProvider>
    );

    const video = container.querySelector("video") as HTMLVideoElement;
    expect(video).toBeTruthy();
    expect(video.className).toContain("object-contain");
    expect(video.className).toContain("w-full");
    expect(video.className).toContain("h-full");
    expect(video.className).not.toContain("video-js");

    // Before metadata, duration shows --:-- rather than misleading 0:00 / 0:00
    expect(screen.getByText("--:--")).toBeTruthy();

    // Emulate browser delivering ultrawide dimensions + duration via durationchange
    defineVideoProp(video, "videoWidth", 1920);
    defineVideoProp(video, "videoHeight", 800);
    defineVideoProp(video, "duration", 2389);
    fireEvent(video, new Event("loadedmetadata"));
    fireEvent(video, new Event("durationchange"));

    await waitFor(() => {
      expect(screen.getByText("39:49")).toBeTruthy();
      expect(screen.getByText(/1920×800/)).toBeTruthy();
    });

    const stage = video.parentElement as HTMLDivElement;
    expect(stage.style.aspectRatio).toBe("2400 / 1000");

    // Emulate portrait video metadata: preserves portrait ratio cleanly without distortion
    defineVideoProp(video, "videoWidth", 720);
    defineVideoProp(video, "videoHeight", 1280);
    fireEvent(video, new Event("resize"));
    await waitFor(() => {
      expect(stage.style.aspectRatio).toBe("563 / 1000");
      expect(screen.getByText(/720×1280/)).toBeTruthy();
    });

    // Timeline seeking updates currentTime cleanly
    const range = screen.getByLabelText("Seek timeline") as HTMLInputElement;
    fireEvent.change(range, { target: { value: "125" } });
    expect(screen.getByText("2:05")).toBeTruthy();
  });

  it("shows only actual qualities, switches quality while restoring position, and applies 1.75x speed", async () => {
    const { container } = render(
      <ToastProvider>
        <CinemaPlayerShell
          details={MOVIE_TITLE}
          initialBundle={BUNDLE}
          season={0}
          episode={0}
        />
      </ToastProvider>
    );

    const video = container.querySelector("video") as HTMLVideoElement;
    defineVideoProp(video, "duration", 1000);
    defineVideoProp(video, "currentTime", 95);
    fireEvent(video, new Event("loadedmetadata"));

    expect(screen.queryByLabelText("Series episodes and playback controls")).toBeNull();

    // Quality menu shows only actual available variants
    fireEvent.click(screen.getByLabelText("Quality menu"));
    expect(screen.getByRole("button", { name: /480p/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /720p/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /1080p/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Auto/i })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /480p/i }));
    expect(screen.getByText("Quality switched to 480p")).toBeTruthy();

    // Switching stream preserves previous playback timestamp once metadata loads
    defineVideoProp(video, "currentTime", 0);
    defineVideoProp(video, "duration", 1000);
    fireEvent(video, new Event("loadedmetadata"));
    expect(video.currentTime).toBe(95);

    // Speed menu supports 1.75x and applies to HTMLVideoElement.playbackRate
    fireEvent.click(screen.getByLabelText("Playback speed"));
    fireEvent.click(screen.getByRole("button", { name: "1.75x" }));
    expect(video.playbackRate).toBe(1.75);
    expect(screen.getByText("1.75x")).toBeTruthy();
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

    fireEvent.click(screen.getByLabelText("Subtitles menu"));
    fireEvent.click(screen.getByText("+0.5s"));

    await waitFor(() => {
      expect(screen.getAllByText("Subtitles unavailable").length).toBeGreaterThan(0);
    });
  });

  it("enters fallback immersive cinema mode on browsers without native fullscreen, hides clutter, allows Episodes sheet, and restores scroll on Escape", async () => {
    const scrollToSpy = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    Object.defineProperty(window, "scrollY", { configurable: true, value: 320 });

    render(
      <ToastProvider>
        <CinemaPlayerShell
          details={SERIES_TITLE}
          initialBundle={BUNDLE}
          season={1}
          episode={1}
        />
      </ToastProvider>
    );

    // No native requestFullscreen defined in jsdom -> triggers immersive fallback mode
    fireEvent.click(screen.getByLabelText("Enter fullscreen"));

    await waitFor(() => {
      expect(document.body.style.overflow).toBe("hidden");
      expect(screen.getByLabelText("Exit fullscreen")).toBeTruthy();
      expect(screen.getByLabelText("Episodes list")).toBeTruthy();
      expect(screen.getByLabelText("Fill screen (crop edges)")).toBeTruthy();
    });

    // Open in-fullscreen Episodes drawer explicitly
    fireEvent.click(screen.getByLabelText("Episodes list"));
    expect(screen.getByLabelText("Close episodes panel")).toBeTruthy();

    // First Escape closes Episodes panel; second Escape exits immersive fallback and restores scroll
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByLabelText("Close episodes panel")).toBeNull();
    });

    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(document.body.style.overflow).toBe("");
      expect(scrollToSpy).toHaveBeenCalled();
    });
  });

  it("supports keyboard shortcuts (Left/Right/Up/Down/M/Escape) and ignores inputs", async () => {
    const { container } = render(
      <ToastProvider>
        <CinemaPlayerShell
          details={MOVIE_TITLE}
          initialBundle={BUNDLE}
          season={0}
          episode={0}
        />
      </ToastProvider>
    );

    const video = container.querySelector("video") as HTMLVideoElement;
    defineVideoProp(video, "duration", 500);
    defineVideoProp(video, "currentTime", 50);
    defineVideoProp(video, "volume", 0.5);
    fireEvent(video, new Event("loadedmetadata"));

    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(video.currentTime).toBe(60);

    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(video.currentTime).toBe(50);

    fireEvent.keyDown(window, { key: "ArrowUp" });
    expect(video.volume).toBeCloseTo(0.6, 5);

    fireEvent.keyDown(window, { key: "m" });
    expect(video.muted).toBe(true);

    // Input fields must NOT trigger shortcuts
    const rangeInput = screen.getByLabelText("Volume");
    fireEvent.keyDown(rangeInput, { key: "ArrowRight" });
    expect(video.currentTime).toBe(50);

    // Shortcuts Help modal opens & closes with Escape
    fireEvent.click(screen.getByLabelText("Open keyboard shortcuts help"));
    expect(screen.getByRole("dialog", { name: "Player keyboard shortcuts" })).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Player keyboard shortcuts" })).toBeNull();
  });

  it("syncs new episode bundle props on client navigation and renders Resume + Autoplay Next", async () => {
    savePlaybackProgress({
      item: SERIES_TITLE,
      positionSeconds: 120,
      durationSeconds: 1000,
      season: 1,
      episode: 2,
    });

    const ep2Bundle: MediaResolutionBundle = {
      ...BUNDLE,
      season: 1,
      episode: 2,
      streams: [
        {
          id: "ep2-720",
          label: "720p",
          quality: 720,
          format: "MP4",
          codec: "h264",
          url: "https://proxy.cinemind.name.ng/api/proxy?url=ep2-720",
          isAvailable: true,
        },
      ],
    };

    const { container, rerender } = render(
      <ToastProvider>
        <CinemaPlayerShell
          details={SERIES_TITLE}
          initialBundle={BUNDLE}
          season={1}
          episode={1}
        />
      </ToastProvider>
    );

    const video = container.querySelector("video") as HTMLVideoElement;
    expect(video.getAttribute("src")).toContain("url=720");

    // Switching to Episode 2 via Next.js SearchParams navigation MUST update <video src>
    rerender(
      <ToastProvider>
        <CinemaPlayerShell
          details={SERIES_TITLE}
          initialBundle={ep2Bundle}
          season={1}
          episode={2}
        />
      </ToastProvider>
    );

    await waitFor(() => {
      expect(video.getAttribute("src")).toContain("url=ep2-720");
      expect(screen.getByText("Resume at 2:00?")).toBeTruthy();
    });

    expect(screen.getByLabelText("Series episodes and playback controls")).toBeTruthy();
    expect(screen.getByText("Episode 4")).toBeTruthy();
    expect(screen.queryByText("Episode 3")).toBeNull();

    const autoplayCheckbox = screen.getByLabelText("Autoplay Next") as HTMLInputElement;
    expect(autoplayCheckbox.checked).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Start Over" }));
    expect(screen.queryByText("Resume at 2:00?")).toBeNull();
  });

  it("attempts bounded automatic variant & provider fallback on stream error and renders Replay/Fallback UI when exhausted", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          ...BUNDLE,
          provider: "jsmoviebox",
          fallbackUsed: true,
          streams: [
            {
              id: "fb-480",
              label: "480p",
              quality: 480,
              format: "MP4",
              codec: "h264",
              url: "https://proxy.fastdevelopers.in/api/proxy?url=fb-480",
              isAvailable: true,
            },
          ],
        }),
        { status: 200 }
      )
    );

    const singleStreamBundle: MediaResolutionBundle = {
      ...BUNDLE,
      streams: [BUNDLE.streams[1]!],
    };

    const { container, rerender } = render(
      <ToastProvider>
        <CinemaPlayerShell
          details={MOVIE_TITLE}
          initialBundle={singleStreamBundle}
          season={0}
          episode={0}
        />
      </ToastProvider>
    );

    const video = container.querySelector("video") as HTMLVideoElement;
    // Simulating initial 720p failure with no alternate local stream triggers bounded fallback provider once
    fireEvent(video, new Event("error"));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining("/api/media/resolve?provider=jsmoviebox")
      );
      expect(screen.getByText("Fallback Active")).toBeTruthy();
    });

    // Triggering error on fallback too must stop without infinite retries and show Error overlay
    fireEvent(video, new Event("error"));
    await waitFor(() => {
      expect(screen.getByText("Playback Unavailable")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
      expect(
        screen.getByRole("button", { name: "Try Fallback Provider" })
      ).toBeTruthy();
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // End of video shows Completed overlay cleanly
    rerender(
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
  });
});
