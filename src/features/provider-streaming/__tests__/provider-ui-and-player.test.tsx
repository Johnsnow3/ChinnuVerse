// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { MobileBottomNav } from "@/components/layout/MobileBottomNav";
import { StreamingDetailClient } from "../components/StreamingDetailClient";
import { AudioTrackDialog } from "../components/player/AudioTrackDialog";
import { SubtitleDialog } from "../components/player/SubtitleDialog";
import { PlaybackSpeedDialog } from "../components/player/PlaybackSpeedDialog";
import { ServerQualityDialog } from "../components/player/ServerQualityDialog";
import { saveStreamingProgress } from "../utils/storage";

let mockPathname = "/";
const replaceMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: replaceMock, push: vi.fn(), back: vi.fn() }),
  usePathname: () => mockPathname,
  useSearchParams: () => new URLSearchParams(),
}));

describe("Provider Streaming Detail UI & Player Dialogs", () => {
  beforeEach(() => {
    window.localStorage.clear();
    mockPathname = "/";
    replaceMock.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it("hides MobileBottomNav on /providers/*/watch dedicated player routes", () => {
    mockPathname = "/providers/NetflixMirror/watch";
    render(
      <ToastProvider>
        <MobileBottomNav />
      </ToastProvider>
    );
    expect(
      screen.queryByRole("navigation", { name: "Mobile bottom navigation" })
    ).toBeNull();
  });

  it("follows authoritative metadata type & linkList rather than title assumptions, showing Resume only with saved progress", () => {
    const spiderSeriesMeta = {
      title: "Spider-Man: Brand New Day",
      synopsis: "Superhero sequel",
      image: "https://example.com/spider.jpg",
      imdbId: "",
      type: "series",
      cast: ["Tom Holland"],
      tags: ["2026", "US", "Sci-Fi Movies"],
      linkList: [
        {
          title: "Season 1",
          episodesLink: "82647423|82647423||Spider-Man|1",
        },
      ],
    };

    render(
      <ToastProvider>
        <StreamingDetailClient
          providerId="NetflixMirror"
          displayName="Netflix"
          metaLink="82647423||Spider-Man"
          meta={spiderSeriesMeta}
          initialEpisodes={[{ title: "Episode 1", link: "ep-1-link" }]}
        />
      </ToastProvider>
    );

    // Without progress -> shows Watch Now + Season 1 select + Episode 1
    expect(screen.getByText("Watch Now")).toBeTruthy();
    expect(screen.getByLabelText("Select season")).toBeTruthy();
    expect(screen.getAllByText("Episode 1").length).toBeGreaterThanOrEqual(1);

    // Save genuine progress and re-render -> dusty pink Resume card appears
    saveStreamingProgress({
      providerId: "NetflixMirror",
      titleLink: "82647423||Spider-Man",
      episodeLink: "ep-1-link",
      title: "Spider-Man: Brand New Day",
      episodeLabel: "Episode 1",
      mediaType: "series",
      positionSeconds: 300,
      durationSeconds: 7200,
    });

    cleanup();
    render(
      <ToastProvider>
        <StreamingDetailClient
          providerId="NetflixMirror"
          displayName="Netflix"
          metaLink="82647423||Spider-Man"
          meta={spiderSeriesMeta}
          initialEpisodes={[{ title: "Episode 1", link: "ep-1-link" }]}
        />
      </ToastProvider>
    );

    expect(screen.getByText("Resume")).toBeTruthy();
    expect(screen.getByText(/Episode 1 · 1h 55m left/)).toBeTruthy();

    // Authoritative movie metadata without episodesLink omits Season selector
    cleanup();
    render(
      <ToastProvider>
        <StreamingDetailClient
          providerId="DisneyMirror"
          displayName="Disney+"
          metaLink="60004481|hs|Spider-Man"
          meta={{
            title: "Spider-Man",
            synopsis: "Film synopsis",
            image: "https://example.com/sm.jpg",
            imdbId: "",
            type: "movie",
            cast: [],
            tags: ["2002"],
            linkList: [
              {
                title: "Spider-Man",
                directLinks: [
                  { title: "Spider-Man", link: "60004481|hs|Spider-Man", type: "movie" },
                ],
              },
            ],
          }}
          initialEpisodes={[]}
        />
      </ToastProvider>
    );

    expect(screen.queryByLabelText("Select season")).toBeNull();
    expect(screen.getByText("Play")).toBeTruthy();
  });

  it("renders truthful Audio, working Subtitle Delay, Playback Speed presets, and 2-column Server/Quality dialogs", () => {
    const onSelectTrack = vi.fn();
    render(
      <AudioTrackDialog
        tracks={[
          { id: 0, name: "Hindi", lang: "hin", details: "hin · Track 1" },
          { id: 1, name: "Telugu", lang: "tel", details: "tel · Track 2" },
        ]}
        selectedTrackId={1}
        onSelectTrack={onSelectTrack}
        onClose={vi.fn()}
      />
    );
    expect(
      (screen.getByRole("button", { name: "Decrease audio delay (unsupported)" }) as HTMLButtonElement).disabled
    ).toBe(true);
    fireEvent.click(screen.getByText("Hindi"));
    expect(onSelectTrack).toHaveBeenCalledWith(0);

    cleanup();
    const onDelay = vi.fn();
    const onSelectSub = vi.fn();
    render(
      <SubtitleDialog
        subtitles={[
          {
            id: "sub-en",
            label: "English [CC]",
            language: "English",
            sourceMimeType: "application/x-subrip",
            vttBaseUrl: "/api/providers/streaming/subtitle?t=abc",
          },
        ]}
        selectedSubtitleId="sub-en"
        delaySeconds={0}
        subtitleError={null}
        onChangeDelay={onDelay}
        onSelectSubtitle={onSelectSub}
        onClose={vi.fn()}
      />
    );
    fireEvent.click(screen.getByLabelText("Increase subtitle delay by 0.25s"));
    expect(onDelay).toHaveBeenCalledWith(0.25);
    fireEvent.click(screen.getByText("Disabled"));
    expect(onSelectSub).toHaveBeenCalledWith(null);

    cleanup();
    const onRate = vi.fn();
    render(
      <PlaybackSpeedDialog
        playbackRate={1.0}
        onChangeRate={onRate}
        onClose={vi.fn()}
      />
    );
    fireEvent.click(screen.getByText("1.5x"));
    expect(onRate).toHaveBeenCalledWith(1.5);

    cleanup();
    const onSelectServer = vi.fn();
    const onSelectLevel = vi.fn();
    render(
      <ServerQualityDialog
        servers={[
          {
            id: "srv-0",
            serverName: "Netflix Low HD",
            streamType: "m3u8",
            reportedQuality: "480",
            reportedHeight: 480,
            playbackUrl: "/api/providers/streaming/hls?t=0",
            subtitles: [],
          },
        ]}
        selectedServerIdx={0}
        variantLevels={[
          { index: 0, height: 720, width: 1280, bitrate: 600_000, label: "720p" },
          { index: 1, height: 480, width: 854, bitrate: 400_000, label: "480p" },
        ]}
        selectedLevelIndex={-1}
        onSelectServer={onSelectServer}
        onSelectLevel={onSelectLevel}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByText("Auto")).toBeTruthy();
    fireEvent.click(screen.getByText("720p"));
    expect(onSelectLevel).toHaveBeenCalledWith(0);
  });
});
