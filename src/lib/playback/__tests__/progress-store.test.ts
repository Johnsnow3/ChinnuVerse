// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import {
  getAdjacentEpisodes,
  getPlaybackProgress,
  pickBestInitialVariant,
  resetPlaybackProgress,
  savePlaybackProgress,
} from "../progress-store";
import type { MovieCard, PlaybackVariant, SeasonSummary } from "@/types/media";

const SAMPLE_CARD: MovieCard = {
  id: "moviebox:100",
  provider: "moviebox",
  providerId: "100",
  subjectId: "100",
  detailPath: "test-movie",
  title: "Test Movie",
  genres: ["Drama"],
  mediaType: "movie",
  hasResource: true,
};

describe("M6 playback progress store & helpers", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("saves progress, marks >=90% as completed, and resets cleanly", () => {
    const mid = savePlaybackProgress({
      item: SAMPLE_CARD,
      positionSeconds: 500,
      durationSeconds: 1000,
    });
    expect(mid?.completed).toBe(false);
    expect(getPlaybackProgress("moviebox", "100")?.positionSeconds).toBe(500);

    const done = savePlaybackProgress({
      item: SAMPLE_CARD,
      positionSeconds: 910,
      durationSeconds: 1000,
    });
    expect(done?.completed).toBe(true);

    resetPlaybackProgress("moviebox", "100");
    expect(getPlaybackProgress("moviebox", "100")).toBeNull();
  });

  it("picks lowest available quality (360p -> 480p -> lowest) by default and never silently upgrades unavailable saved quality", () => {
    const variantsWith360H264: PlaybackVariant[] = [
      {
        id: "1",
        label: "360p",
        quality: 360,
        format: "MP4",
        codec: "h264",
        url: "https://example.com/360.mp4",
        isAvailable: true,
      },
      {
        id: "2",
        label: "480p",
        quality: 480,
        format: "MP4",
        codec: "h264",
        url: "https://example.com/480.mp4",
        isAvailable: true,
      },
      {
        id: "3",
        label: "1080p",
        quality: 1080,
        format: "MP4",
        codec: "h264",
        url: "https://example.com/1080.mp4",
        isAvailable: true,
      },
    ];

    // No saved preference -> prefers 360p
    expect(pickBestInitialVariant(variantsWith360H264, null)?.quality).toBe(360);
    // Saved 1080p honored when available
    expect(pickBestInitialVariant(variantsWith360H264, 1080)?.quality).toBe(1080);
    // Saved 720p unavailable -> chooses lowest available (360p), NEVER silently jumps to 1080p
    expect(pickBestInitialVariant(variantsWith360H264, 720)?.quality).toBe(360);

    // When 360p is HEVC, prefers lowest H.264 compatible (480p), NOT 1080p
    const hevc360: PlaybackVariant[] = [
      { ...variantsWith360H264[0]!, codec: "hevc" },
      variantsWith360H264[1]!,
      variantsWith360H264[2]!,
    ];
    expect(pickBestInitialVariant(hevc360, null)?.quality).toBe(480);
    expect(pickBestInitialVariant(hevc360, 720)?.quality).toBe(480);
    // Explicit 360 saved preference still honors exact variant when selected
    expect(pickBestInitialVariant(hevc360, 360)?.quality).toBe(360);
  });

  it("computes sparse cross-season prev/next episode pointers accurately", () => {
    const seasons: SeasonSummary[] = [
      {
        seasonNumber: 1,
        maxEpisodes: 7,
        availableEpisodes: [1, 2, 4, 5, 6, 7],
        resolutions: [720],
      },
      {
        seasonNumber: 2,
        maxEpisodes: 2,
        availableEpisodes: [1, 2],
        resolutions: [1080],
      },
    ];

    expect(getAdjacentEpisodes(seasons, 1, 2)).toEqual({
      prev: { season: 1, episode: 1 },
      next: { season: 1, episode: 4 },
    });

    expect(getAdjacentEpisodes(seasons, 1, 7)).toEqual({
      prev: { season: 1, episode: 6 },
      next: { season: 2, episode: 1 },
    });
  });
});
