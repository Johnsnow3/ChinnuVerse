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

    const stage = video.parentElement?.parentElement as HTMLDivElement;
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

    fireEvent.click(screen.getByRole("button", { name: /720p/i }));
    expect(screen.getByText("Quality switched to 720p")).toBeTruthy();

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
    // Defaults to lowest available quality (480p in BUNDLE) instead of 720p
    expect(video.getAttribute("src")).toContain("url=480");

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

  it("never automatically switches quality or silently triggers secondary provider during slow startup or stream error, and honors primary-only retry + manual controls", async () => {
    vi.useFakeTimers();

    const bundleWith360And1080: MediaResolutionBundle = {
      ...BUNDLE,
      provider: "jsmoviebox",
      streams: [
        {
          id: "s360",
          label: "360p",
          quality: 360,
          format: "MP4",
          codec: "h264",
          url: "https://proxy.fastdevelopers.in/api/proxy?url=360",
          isAvailable: true,
        },
        {
          id: "s720",
          label: "720p",
          quality: 720,
          format: "MP4",
          codec: "h264",
          url: "https://proxy.fastdevelopers.in/api/proxy?url=720",
          isAvailable: true,
        },
      ],
    };

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          ...bundleWith360And1080,
          fallbackUsed: false,
        }),
        { status: 200 }
      )
    );

    const { container } = render(
      <ToastProvider>
        <CinemaPlayerShell
          details={{ ...MOVIE_TITLE, provider: "jsmoviebox" }}
          initialBundle={bundleWith360And1080}
          season={0}
          episode={0}
        />
      </ToastProvider>
    );

    const video = container.querySelector("video") as HTMLVideoElement;
    // Starts at lowest available (360p)
    expect(video.getAttribute("src")).toContain("url=360");

    // Slow startup: loadedmetadata + buffering for 20s must NOT fail or switch quality/provider
    fireEvent(video, new Event("loadstart"));
    defineVideoProp(video, "duration", 3200);
    fireEvent(video, new Event("loadedmetadata"));
    fireEvent(video, new Event("progress"));

    vi.advanceTimersByTime(20_000);
    expect(video.getAttribute("src")).toContain("url=360");
    expect(screen.queryByText("Playback Unavailable")).toBeNull();
    expect(screen.queryByText("Fallback Active")).toBeNull();

    // Actual `playing` event clears buffering/loading cleanly without changing quality
    fireEvent(video, new Event("playing"));
    expect(video.getAttribute("src")).toContain("url=360");

    // Real clickable controls: bottom Play/Pause, Rewind 10s, Forward 10s, Mute, Subtitles anchored menu
    defineVideoProp(video, "paused", false);
    defineVideoProp(video, "currentTime", 120);
    const pauseMock = vi.fn();
    defineVideoProp(video, "pause", pauseMock);
    fireEvent.click(screen.getByLabelText("Pause video"));
    expect(pauseMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByLabelText("Seek forward 10 seconds"));
    expect(video.currentTime).toBe(130);
    fireEvent.click(screen.getByLabelText("Seek backward 10 seconds"));
    expect(video.currentTime).toBe(120);

    fireEvent.click(screen.getByLabelText("Mute"));
    expect(video.muted).toBe(true);

    // Subtitle menu stays anchored inside menu container cleanly (never fixed bottom-4 footer displacement!)
    fireEvent.click(screen.getByLabelText("Subtitles menu"));
    const subMenu = screen.getByRole("menu", { name: "Subtitles options" });
    expect(subMenu.className).toContain("absolute");
    expect(subMenu.className).not.toContain("fixed");

    // Hard error MUST keep selected quality (360p) unchanged and NEVER silently call fallback provider
    defineVideoProp(video, "error", { code: 4 } as MediaError);
    fireEvent(video, new Event("error"));

    vi.useRealTimers();

    await waitFor(() => {
      expect(screen.getByText("Playback Unavailable")).toBeTruthy();
      expect(video.getAttribute("src")).toContain("url=360");
      expect(screen.queryByText("Fallback Active")).toBeNull();
    });

    // Clicking manual Retry resolves primary cleanly without stale provider override
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.not.stringContaining("provider=moviebox"),
        expect.anything()
      );
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining("/api/media/resolve?subjectId="),
        expect.anything()
      );
    });
  });

  it("does not fail idle preload=metadata on canplay, exposes redacted diagnostics, and auto-refreshes expired URLs once without switching quality", async () => {
    vi.useFakeTimers();

    const initial360And720: MediaResolutionBundle = {
      ...BUNDLE,
      provider: "jsmoviebox",
      streams: [
        {
          id: "s360",
          label: "360p",
          quality: 360,
          format: "MP4",
          codec: "h264",
          url: "https://proxy.fastdevelopers.in/api/proxy?url=expired360&sign=secret123",
          isAvailable: true,
        },
        {
          id: "s720",
          label: "720p",
          quality: 720,
          format: "MP4",
          codec: "h264",
          url: "https://proxy.fastdevelopers.in/api/proxy?url=720",
          isAvailable: true,
        },
      ],
    };

    const refreshedBundle: MediaResolutionBundle = {
      ...initial360And720,
      streams: [
        {
          ...initial360And720.streams[0]!,
          url: "https://proxy.fastdevelopers.in/api/proxy?url=fresh360&sign=freshsecret",
        },
        initial360And720.streams[1]!,
      ],
    };

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const u = String(input);
      if (u.includes("/api/media/probe")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              ok: false,
              statusCode: 403,
              contentType: "text/plain",
              contentLength: null,
              acceptRanges: null,
              contentRange: null,
              expiredLikely: true,
              upstreamError: "Upstream returned HTTP 403",
            }),
            { status: 200 }
          )
        );
      }
      if (u.includes("/api/media/resolve")) {
        return Promise.resolve(
          new Response(JSON.stringify({ ...refreshedBundle, fallbackUsed: false }), {
            status: 200,
          })
        );
      }
      return Promise.resolve(new Response("{}", { status: 404 }));
    });

    const { container } = render(
      <ToastProvider>
        <CinemaPlayerShell
          details={{ ...MOVIE_TITLE, provider: "jsmoviebox" }}
          initialBundle={initial360And720}
          season={0}
          episode={0}
          canViewDiagnostics
        />
      </ToastProvider>
    );

    const video = container.querySelector("video") as HTMLVideoElement;
    expect(video.getAttribute("crossorigin")).toBeNull();
    expect(video.getAttribute("src")).toContain("expired360");

    // Emulate idle metadata + canplay while paused awaiting user click: long idle wait must NOT timeout
    defineVideoProp(video, "readyState", 4);
    defineVideoProp(video, "paused", true);
    defineVideoProp(video, "duration", 1800);
    fireEvent(video, new Event("loadstart"));
    fireEvent(video, new Event("loadedmetadata"));
    fireEvent(video, new Event("canplay"));

    vi.advanceTimersByTime(120_000);
    expect(screen.queryByText("Playback Unavailable")).toBeNull();

    // Verify Dev/Admin Stream Diagnostics shows sanitized host & never exposes signed tokens
    fireEvent.click(screen.getByRole("button", { name: "Stream Diagnostics" }));
    const diagSection = screen.getByLabelText("Stream diagnostics");
    expect(diagSection.textContent).toContain("https://proxy.fastdevelopers.in/api/proxy");
    expect(diagSection.textContent).not.toContain("secret123");

    // Simulate expired URL error -> probes once and auto-refreshes same 360p quality from primary
    vi.useRealTimers();
    defineVideoProp(video, "error", { code: 4 } as MediaError);
    fireEvent(video, new Event("error"));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        "/api/media/probe",
        expect.objectContaining({ method: "POST" })
      );
      expect(video.getAttribute("src")).toContain("fresh360");
    });
  });

  it("renders a single Back button to Home (no history.back, no duplicate overlay Back, no public source label), and hides top nav strip during fullscreen", async () => {
    const backSpy = vi.fn();
    Object.defineProperty(window.history, "length", {
      configurable: true,
      value: 3,
    });
    Object.defineProperty(document, "referrer", {
      configurable: true,
      value: `${window.location.origin}/movie/jsmoviebox/5390197429792821032`,
    });
    window.history.back = backSpy;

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

    const backLinks = screen.getAllByRole("link", { name: /Back/i });
    expect(backLinks.length).toBe(1);
    expect(backLinks[0]?.getAttribute("href")).toBe("/");
    expect(screen.queryByLabelText("Back to title details")).toBeNull();
    expect(screen.queryByText(/Source:/i)).toBeNull();
    expect(screen.queryByText(/JSMovieBox/i)).toBeNull();
    expect(screen.queryByText(/MovieBox/i)).toBeNull();
    expect(screen.queryByRole("button", { name: /Stream Diagnostics/i })).toBeNull();

    fireEvent.click(backLinks[0]!);
    expect(backSpy).not.toHaveBeenCalled();

    // Entering fullscreen hides page Back link cleanly so player exit fullscreen owns navigation
    fireEvent.click(screen.getByLabelText("Enter fullscreen"));
    await waitFor(() => {
      expect(screen.queryByRole("link", { name: "Back" })).toBeNull();
      expect(screen.getByLabelText("Back from fullscreen")).toBeTruthy();
    });
  });
});
