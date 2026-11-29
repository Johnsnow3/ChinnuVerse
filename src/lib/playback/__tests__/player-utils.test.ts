import { describe, expect, it } from "vitest";
import {
  computeAspectMetrics,
  formatClock,
  formatDurationClock,
  pickAlternateRecoverableVariant,
} from "../player-utils";
import type { PlaybackVariant } from "@/types/media";

describe("playback player-utils", () => {
  it("formats clock and duration safely without NaN or premature 0:00 duration", () => {
    expect(formatClock(NaN)).toBe("0:00");
    expect(formatClock(-15)).toBe("0:00");
    expect(formatClock(65)).toBe("1:05");
    expect(formatClock(3665)).toBe("1:01:05");

    expect(formatDurationClock(0)).toBe("--:--");
    expect(formatDurationClock(Number.POSITIVE_INFINITY)).toBe("--:--");
    expect(formatDurationClock(2389)).toBe("39:49");
  });

  it("computes accurate landscape, ultrawide, portrait, and fallback aspect ratios", () => {
    expect(computeAspectMetrics(null)).toEqual({
      ratio: 16 / 9,
      isPortrait: false,
      aspectStyle: "16 / 9",
    });

    const hd = computeAspectMetrics({ width: 1280, height: 720 });
    expect(hd.isPortrait).toBe(false);
    expect(hd.aspectStyle).toBe("1778 / 1000");

    const ultrawide = computeAspectMetrics({ width: 1920, height: 800 });
    expect(ultrawide.isPortrait).toBe(false);
    expect(ultrawide.aspectStyle).toBe("2400 / 1000");

    const portrait = computeAspectMetrics({ width: 720, height: 1280 });
    expect(portrait.isPortrait).toBe(true);
    expect(portrait.aspectStyle).toBe("563 / 1000");
  });

  it("picks untried H.264 recoverable variant before HEVC", () => {
    const variants: PlaybackVariant[] = [
      {
        id: "360",
        label: "360p",
        quality: 360,
        format: "MP4",
        codec: "hevc",
        url: "https://cdn.example/360.mp4",
        isAvailable: true,
      },
      {
        id: "480",
        label: "480p",
        quality: 480,
        format: "MP4",
        codec: "h264",
        url: "https://cdn.example/480.mp4",
        isAvailable: true,
      },
      {
        id: "720",
        label: "720p",
        quality: 720,
        format: "MP4",
        codec: "h264",
        url: "https://cdn.example/720.mp4",
        isAvailable: true,
      },
    ];

    const alt = pickAlternateRecoverableVariant(
      variants,
      variants[2]!,
      new Set(["https://cdn.example/720.mp4"])
    );
    expect(alt?.label).toBe("480p");
  });
});
