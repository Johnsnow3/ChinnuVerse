// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen as rtlScreen,
  waitFor,
} from "@testing-library/react";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { StreamingProviderHubClient } from "../components/StreamingProviderHubClient";
import { StreamingDetailClient } from "../components/StreamingDetailClient";
import { ProviderPlayerShell } from "../components/player/ProviderPlayerShell";
import {
  requestOttLandscapeOrientation,
  restoreOttOrientationSafely,
} from "../utils/orientation";
import type { ProviderDirectoryItem } from "../types";

const routerPushMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: routerPushMock, refresh: vi.fn() }),
  usePathname: () => "/providers/NetflixMirror/watch",
}));

vi.mock("hls.js", () => {
  class MockHls {
    static Events = {
      MANIFEST_PARSED: "hlsManifestParsed",
      AUDIO_TRACKS_UPDATED: "hlsAudioTracksUpdated",
      AUDIO_TRACK_SWITCHED: "hlsAudioTrackSwitched",
      LEVEL_SWITCHED: "hlsLevelSwitched",
      ERROR: "hlsError",
    };
    static ErrorTypes = {
      NETWORK_ERROR: "networkError",
      MEDIA_ERROR: "mediaError",
    };
    static isSupported() {
      return true;
    }
    loadSource() {}
    attachMedia() {}
    on() {}
    destroy() {}
  }
  return { default: MockHls };
});

const SAMPLE_DIRECTORY: ProviderDirectoryItem[] = [
  {
    providerId: "NetflixMirror",
    displayName: "Netflix",
    tagline: "Movies, Series & Originals",
    cardAspect: "poster",
    brandAccentHex: "#E50914",
    brandTintClass: "from-[#E50914]/20",
    apiInfo: {
      id: "NetflixMirror",
      name: "NetflixMirror",
      version: "1.0",
      category: "global",
      enabled: true,
      adult: false,
      hasSettings: false,
      modules: ["catalog"],
      capabilities: {
        catalog: true,
        genres: true,
        posts: true,
        search: true,
        meta: true,
        episodes: true,
        stream: true,
        settings: false,
        settingsAction: false,
        dynamicCatalog: false,
        requiresWebView: "none",
        supportsDrmMetadata: false,
      },
      status: "operational",
      lastTestedAt: null,
      limitations: [],
    },
    status: {
      id: "NetflixMirror",
      name: "NetflixMirror",
      enabled: true,
      modules: ["catalog"],
      limitations: [],
      status: "operational",
      lastTestedAt: null,
      lastOperation: null,
      lastLatencyMs: null,
      lastErrorCode: null,
      lastErrorMessage: null,
    },
  },
  {
    providerId: "DisneyMirror",
    displayName: "Disney+",
    tagline: "Disney, Pixar, Marvel & Originals",
    cardAspect: "poster",
    brandAccentHex: "#113CCF",
    brandTintClass: "from-[#113CCF]/20",
    apiInfo: null,
    status: null,
  },
  {
    providerId: "PrimeMirror",
    displayName: "Prime Video",
    tagline: "Amazon Originals & Movies",
    cardAspect: "landscape",
    brandAccentHex: "#00A8E1",
    brandTintClass: "from-[#00A8E1]/20",
    apiInfo: null,
    status: null,
  },
];

describe("OTT UI Cleanups & Landscape-First Player", () => {
  const originalFetch = global.fetch;
  const originalMatchMedia = window.matchMedia;
  const originalInnerWidth = window.innerWidth;
  const originalInnerHeight = window.innerHeight;
  const originalOrientationDescriptor = Object.getOwnPropertyDescriptor(
    window.screen,
    "orientation"
  );

  beforeEach(() => {
    localStorage.clear();
    routerPushMock.mockReset();
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      writable: true,
      value: 390,
    });
    Object.defineProperty(window, "innerHeight", {
      configurable: true,
      writable: true,
      value: 844,
    });
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("coarse"),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
  });

  afterEach(() => {
    cleanup();
    global.fetch = originalFetch;
    window.matchMedia = originalMatchMedia;
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      writable: true,
      value: originalInnerWidth,
    });
    Object.defineProperty(window, "innerHeight", {
      configurable: true,
      writable: true,
      value: originalInnerHeight,
    });
    if (originalOrientationDescriptor) {
      Object.defineProperty(
        window.screen,
        "orientation",
        originalOrientationDescriptor
      );
    }
    vi.restoreAllMocks();
  });

  it("renders clean OTT Hub and Detail labels without status badges or *Mirror IDs", () => {
    render(
      <StreamingProviderHubClient
        directory={SAMPLE_DIRECTORY}
        initialSections={[
          {
            providerId: "NetflixMirror",
            shelves: [
              {
                shelf: { title: "Trending Now", filter: "trending" },
                items: [
                  {
                    title: "Stranger Things",
                    link: "tt4574334",
                    image: "https://example.com/st.jpg",
                  },
                ],
              },
            ],
          },
        ]}
      />
    );

    expect(
      rtlScreen.getByRole("heading", { name: /All Your.*OTT in One Place/i })
    ).toBeTruthy();
    expect(rtlScreen.getAllByText("Netflix").length).toBeGreaterThanOrEqual(1);
    expect(rtlScreen.getAllByText("Disney+").length).toBeGreaterThanOrEqual(1);
    expect(rtlScreen.getAllByText("Prime Video").length).toBeGreaterThanOrEqual(1);
    expect(rtlScreen.queryByText(/Operational/i)).toBeNull();
    expect(rtlScreen.queryByText(/Untested/i)).toBeNull();
    expect(rtlScreen.queryByText(/NetflixMirror/i)).toBeNull();
    expect(rtlScreen.queryByText(/DisneyMirror/i)).toBeNull();
    expect(rtlScreen.queryByText(/PrimeMirror/i)).toBeNull();

    cleanup();
    render(
      <ToastProvider>
        <StreamingDetailClient
          providerId="NetflixMirror"
          displayName="Netflix"
          metaLink="tt4574334"
          meta={{
            title: "Stranger Things",
            synopsis: "Kids uncover supernatural mysteries.",
            image: "",
            imdbId: "tt4574334",
            type: "series",
            cast: [],
            tags: ["Sci-Fi"],
            linkList: [],
          }}
          initialEpisodes={[]}
        />
      </ToastProvider>
    );

    const synopsisHeading = rtlScreen.getByRole("heading", {
      name: "Synopsis",
    });
    expect(synopsisHeading.parentElement?.textContent).toContain("Netflix");
    expect(rtlScreen.queryByText(/NetflixMirror/i)).toBeNull();
  });

  it("truthfully reports orientation lock support, rejection, and unlock cleanup", async () => {
    Object.defineProperty(window.screen, "orientation", {
      configurable: true,
      value: { type: "portrait-primary" },
    });
    expect(await requestOttLandscapeOrientation()).toBe("unsupported");

    const lockMock = vi.fn().mockRejectedValue(new Error("Fullscreen required"));
    const unlockMock = vi.fn();
    Object.defineProperty(window.screen, "orientation", {
      configurable: true,
      value: { lock: lockMock, unlock: unlockMock, type: "portrait-primary" },
    });
    expect(await requestOttLandscapeOrientation()).toBe("rejected");

    lockMock.mockResolvedValueOnce(undefined);
    expect(await requestOttLandscapeOrientation()).toBe("locked");
    restoreOttOrientationSafely();
    expect(unlockMock).toHaveBeenCalledTimes(1);
  });

  it("shows responsive portrait fallback when orientation lock rejects and triggers fullscreen+landscape CTA", async () => {
    const lockMock = vi.fn().mockRejectedValue(new Error("Gesture required"));
    const unlockMock = vi.fn();
    Object.defineProperty(window.screen, "orientation", {
      configurable: true,
      value: { lock: lockMock, unlock: unlockMock, type: "portrait-primary" },
    });

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        servers: [
          {
            id: "srv-0",
            serverName: "Primary Server",
            streamType: "mp4",
            reportedQuality: "720p",
            reportedHeight: 720,
            playbackUrl: "https://example.com/video.mp4",
            subtitles: [],
          },
        ],
      }),
    } as Response);

    const requestFsMock = vi.fn().mockImplementation(async () => {
      lockMock.mockResolvedValueOnce(undefined);
    });

    render(
      <ProviderPlayerShell
        providerId="NetflixMirror"
        displayName="Netflix"
        streamLink="ep-1"
        titleLink="tt1"
        mediaType="movie"
        title="Test Movie"
      />
    );

    const stage = rtlScreen.getByTestId("provider-streaming-player");
    stage.requestFullscreen = requestFsMock;

    await waitFor(() => {
      expect(stage.getAttribute("data-orientation-status")).toBe("rejected");
      expect(stage.getAttribute("data-layout-mode")).toBe("portrait-fallback");
      expect(rtlScreen.queryByText(/Resolving/i)).toBeNull();
      expect(
        rtlScreen.getByText("Rotate your device for the best full-screen experience")
      ).toBeTruthy();
    });

    // Dismiss button hides orientation hint for the session
    const dismissBtn = rtlScreen.getByRole("button", {
      name: "Dismiss orientation hint",
    });
    fireEvent.click(dismissBtn);
    expect(
      rtlScreen.queryByText("Rotate your device for the best full-screen experience")
    ).toBeNull();
    expect(
      rtlScreen.queryByRole("button", { name: "Enter landscape fullscreen" })
    ).toBeNull();

    // Clicking Play on mobile portrait attempts fullscreen + landscape lock inside gesture
    const videoEl = stage.querySelector("video") as HTMLVideoElement;
    videoEl.play = vi.fn().mockRejectedValue(new Error("Autoplay blocked"));
    fireEvent.canPlay(videoEl);

    const playBtn = await rtlScreen.findByRole("button", { name: "Play" });
    fireEvent.click(playBtn);

    await waitFor(() => {
      expect(requestFsMock).toHaveBeenCalled();
      expect(stage.getAttribute("data-orientation-status")).toBe("locked");
      expect(stage.getAttribute("data-layout-mode")).toBe("landscape");
    });

    fireEvent.click(rtlScreen.getByRole("button", { name: "Back" }));
    expect(unlockMock).toHaveBeenCalled();
  });

  it("locks landscape when allowed and restores orientation on unmount and fatal playback error", async () => {
    const lockMock = vi.fn().mockResolvedValue(undefined);
    const unlockMock = vi.fn();
    Object.defineProperty(window.screen, "orientation", {
      configurable: true,
      value: { lock: lockMock, unlock: unlockMock, type: "portrait-primary" },
    });

    // Fatal error response from stream endpoint -> should unlock orientation
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({
        success: false,
        error: { message: "Stream temporarily unavailable" },
      }),
    } as Response);

    const { unmount } = render(
      <ProviderPlayerShell
        providerId="NetflixMirror"
        displayName="Netflix"
        streamLink="ep-1"
        titleLink="tt1"
        mediaType="movie"
        title="Error Movie"
      />
    );

    await waitFor(() => {
      expect(
        rtlScreen.getByText("Stream temporarily unavailable")
      ).toBeTruthy();
      expect(unlockMock).toHaveBeenCalled();
    });

    unlockMock.mockClear();
    unmount();
    expect(unlockMock).toHaveBeenCalledTimes(1);
  });
});
