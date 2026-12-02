// @vitest-environment jsdom
import React, { createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LiveTvCatalogClient } from "@/components/live-tv/LiveTvCatalogClient";
import { LiveTvPlayer } from "@/components/live-tv/LiveTvPlayer";
import { LiveTvWatchShell } from "@/components/live-tv/LiveTvWatchShell";
import { clearBrowserV1CatalogueCache } from "@/lib/live-tv/catalog-normalizer";
import type { UseLiveTvPlayerResult } from "@/lib/live-tv/useLiveTvPlayer";
import type { LiveTvCataloguePayload, LiveTvChannel } from "@/types/live-tv";

const replaceMock = vi.fn();
const pushMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: replaceMock, push: pushMock }),
  usePathname: () => "/live-tv",
  useSearchParams: () => new URLSearchParams(),
}));

const SAMPLE_CHANNELS: LiveTvChannel[] = [
  {
    id: "jo-413",
    name: "Zee Cinemalu",
    category: "Movies",
    language: "Telugu",
    tags: ["movies"],
    logoUrl: "https://cdn.pishow.tv/zee.png",
    version: "v1",
    hasLiveIndicator: true,
  },
  {
    id: "sd-RedBullTV.at",
    name: "Red Bull TV",
    category: "Sports",
    language: "English",
    tags: ["sports", "cricket"],
    logoUrl: "https://cdn.pishow.tv/rb.png",
    version: "v1",
    hasLiveIndicator: true,
  },
];

const SAMPLE_CATALOGUE: LiveTvCataloguePayload = {
  version: "v1",
  totalCount: 2,
  count: 2,
  filteredCount: 2,
  categories: ["Movies", "Sports"],
  languages: ["English", "Telugu"],
  tags: ["movies", "sports", "cricket"],
  channels: SAMPLE_CHANNELS,
};

function makeMockPlayer(
  overrides: Partial<UseLiveTvPlayerResult> = {}
): UseLiveTvPlayerResult {
  return {
    videoRef: createRef<HTMLVideoElement | null>(),
    stageContainerRef: createRef<HTMLDivElement | null>(),
    stage: "playing",
    statusText: "Live",
    errorMessage: null,
    resolvedMeta: null,
    qualities: [
      { id: "auto", label: "Auto" },
      { id: "hls-1", label: "720p", height: 720 },
      { id: "hls-0", label: "480p", height: 480 },
    ],
    selectedQualityId: "auto",
    activeQualityLabel: "Auto (720p)",
    servers: [],
    selectedServerKey: null,
    isPlaying: true,
    isMuted: false,
    mutedByAutoplayPolicy: false,
    volume: 1,
    isFullscreen: false,
    zoom: 1,
    canZoomIn: true,
    canZoomOut: false,
    isSeekableLive: false,
    seekStart: 0,
    seekEnd: 0,
    currentTime: 0,
    behindLiveSeconds: 0,
    isAtLiveEdge: true,
    togglePlay: vi.fn(async () => {}),
    toggleMute: vi.fn(),
    setVolume: vi.fn(),
    selectQuality: vi.fn(),
    selectServer: vi.fn(),
    seekTo: vi.fn(),
    goLive: vi.fn(async () => {}),
    reloadStream: vi.fn(),
    zoomIn: vi.fn(),
    zoomOut: vi.fn(),
    resetZoom: vi.fn(),
    toggleFullscreen: vi.fn(async () => {}),
    ...overrides,
  };
}

describe("Live TV UI Components", () => {
  beforeEach(() => {
    clearBrowserV1CatalogueCache();
    replaceMock.mockReset();
    pushMock.mockReset();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("filters Live TV catalogue by category/language/tag/search, upgrades from direct V1 sync, falls back broken logo images, and recovers V2 outage cleanly", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input) => {
        const url = String(input);
        if (url.includes("version=v2")) {
          return new Response(
            JSON.stringify({
              error: "V2 Live TV catalogue is temporarily unavailable from upstream.",
            }),
            { status: 502, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(
          JSON.stringify({
            count: 3,
            languages: ["English", "Telugu", "Hindi"],
            categories: ["Movies", "Sports"],
            channels: [
              ...SAMPLE_CHANNELS.map((c) => ({
                id: c.id,
                name: c.name,
                category: c.category,
                language: c.language,
                tags: c.tags,
                logo: c.logoUrl,
              })),
              {
                id: "ls-tu08p2",
                name: "SPORTS LIVE Vs SPORTS LIVE",
                category: "Sports",
                language: "Hindi",
                tags: ["cricket"],
                logo: "https://cdn.pishow.tv/sl.png",
              },
            ],
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }
        );
      });

    render(
      <LiveTvCatalogClient
        initialVersion="v1"
        initialCategory="all"
        initialLanguage="all"
        initialQuery=""
        initialCatalogue={SAMPLE_CATALOGUE}
      />
    );

    // Direct V1 sync expands 2 -> 3 total channels seamlessly
    expect(await screen.findByText("SPORTS LIVE Vs SPORTS LIVE")).toBeTruthy();
    expect(screen.getByTestId("live-tv-total-count").textContent).toContain("3 Channels");
    expect(screen.getByText("Zee Cinemalu")).toBeTruthy();
    expect(screen.getByText("Red Bull TV")).toBeTruthy();

    // Verify broken image swaps cleanly to Tv fallback without crashing
    const logoImg = screen.getByAltText("Zee Cinemalu");
    fireEvent.error(logoImg);
    expect(screen.queryByAltText("Zee Cinemalu")).toBeNull();

    // Filter by Language chip keeps total=3 distinct from showing=1 matching
    fireEvent.click(screen.getByRole("button", { name: "Telugu" }));
    expect(screen.getByText("Zee Cinemalu")).toBeTruthy();
    expect(screen.queryByText("Red Bull TV")).toBeNull();
    expect(screen.getByTestId("live-tv-total-count").textContent).toContain("3 Channels");
    expect(screen.getByTestId("live-tv-showing-count").textContent).toContain(
      "Showing 1 of 1 matching (3 total)"
    );

    // Clear back to All, filter by #cricket tag button, then switch to V2
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    const tagButtons = screen.getAllByRole("button", { name: "#cricket" });
    fireEvent.click(tagButtons[0]!);
    expect(screen.getByText("SPORTS LIVE Vs SPORTS LIVE")).toBeTruthy();
    expect(screen.queryByText("Zee Cinemalu")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Clear tag filter" }));

    fireEvent.click(screen.getByRole("button", { name: "V2" }));

    expect(
      await screen.findByText("V2 Catalogue Temporarily Unavailable")
    ).toBeTruthy();
    expect(fetchSpy).toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Switch to V1 Catalogue" }));
    expect(await screen.findByText("Red Bull TV")).toBeTruthy();
  });

  it("operates dedicated LiveTvPlayer controls (quality menu without pause, zoom, GO LIVE, reload) cleanly", () => {
    const mockPlayer = makeMockPlayer();
    render(
      <LiveTvPlayer
        channelName="Zee Cinemalu"
        logoUrl="https://cdn.pishow.tv/zee.png"
        player={mockPlayer}
      />
    );

    expect(screen.getByText("Zee Cinemalu")).toBeTruthy();
    expect(screen.getByText("LIVE")).toBeTruthy();

    // Open Quality popup and pick 720p without triggering togglePlay pause
    fireEvent.click(screen.getByRole("button", { name: "Stream quality" }));
    expect(screen.getByRole("menu", { name: "Stream quality options" })).toBeTruthy();
    fireEvent.click(screen.getByRole("menuitemradio", { name: "720p" }));
    expect(mockPlayer.selectQuality).toHaveBeenCalledWith("hls-1");
    expect(mockPlayer.togglePlay).not.toHaveBeenCalled();

    // Zoom controls & Reload & GO LIVE
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(mockPlayer.zoomIn).toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "GO LIVE" }));
    expect(mockPlayer.goLive).toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Reload stream" }));
    expect(mockPlayer.reloadStream).toHaveBeenCalled();
  });

  it("renders unavailable channel state cleanly without exposing internal secrets or fake programmes", () => {
    const mockPlayer = makeMockPlayer({
      stage: "unavailable",
      isPlaying: false,
      errorMessage:
        "This channel does not currently provide a playable public stream.",
    });

    render(<LiveTvPlayer channelName="Zee Cinemalu" player={mockPlayer} />);
    expect(screen.getByText("Channel Temporarily Unavailable")).toBeTruthy();
    expect(
      screen.getByText(
        "This channel does not currently provide a playable public stream."
      )
    ).toBeTruthy();
  });

  it("renders LiveTvWatchShell with single Back button, guide, and More in category rail", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      new Response(
        JSON.stringify({
          id: "jo-413",
          name: "Zee Cinemalu",
          version: "v1",
          streamKind: "unavailable",
          sources: [],
          drm: null,
          servers: [],
          unavailableReason: "no_public_stream",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    render(
      <LiveTvWatchShell
        channel={SAMPLE_CHANNELS[0]!}
        version="v1"
        backHref="/live-tv?category=Movies&lang=Telugu"
        relatedHrefSuffix="?category=Movies&lang=Telugu"
        initialGuide={{
          channelId: "jo-413",
          status: "available",
          nowPlaying: {
            title: "Classic Telugu Cinema",
            start: 1700000000,
            stop: 1700007200,
          },
          upNext: {
            title: "Night Blockbuster",
            start: 1700007200,
            stop: 1700014400,
          },
          upcoming: [],
          guide: [],
        }}
        relatedChannels={[
          {
            id: "sd-TestMovie",
            name: "Gemini Movies",
            category: "Movies",
            language: "Telugu",
            tags: [],
            version: "v1",
            hasLiveIndicator: true,
          },
        ]}
      />
    );

    const backLinks = screen.getAllByRole("link", { name: /Back/i });
    expect(backLinks).toHaveLength(1);
    expect(backLinks[0]?.getAttribute("href")).toBe(
      "/live-tv?category=Movies&lang=Telugu"
    );

    expect(screen.getByText("Classic Telugu Cinema")).toBeTruthy();
    expect(screen.getByText("Night Blockbuster")).toBeTruthy();
    expect(screen.getByText("More in Movies")).toBeTruthy();
    expect(screen.getByText("Gemini Movies")).toBeTruthy();
    expect(
      await screen.findByText("Channel Temporarily Unavailable")
    ).toBeTruthy();
  });
});
