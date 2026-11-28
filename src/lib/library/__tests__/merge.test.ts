import { describe, expect, it } from "vitest";
import {
  mergeDownloadHistoryRecords,
  mergePreferences,
  mergeProgressRecords,
  mergeWatchlistRecords,
  sanitizeSafeNextPath,
} from "../merge";
import type { MovieCard } from "@/types/media";
import type { GuestProgressEntry } from "@/components/home/PersonalHomeRails";
import type { DownloadHistoryEntry } from "@/lib/downloads/history-store";

const CARD_A: MovieCard = {
  id: "moviebox:100",
  provider: "moviebox",
  providerId: "100",
  subjectId: "100",
  detailPath: "titanic",
  title: "Titanic",
  genres: ["Drama"],
  mediaType: "movie",
  hasResource: true,
};

const CARD_B: MovieCard = {
  id: "jsmoviebox:200",
  provider: "jsmoviebox",
  providerId: "200",
  subjectId: "200",
  detailPath: "inception",
  title: "Inception",
  genres: ["Sci-Fi"],
  mediaType: "movie",
  hasResource: true,
};

describe("M8 guest-to-cloud merge utilities", () => {
  it("deduplicates watchlist items by provider + subjectId while preserving cloud records", () => {
    const cloud = [{ ...CARD_A, title: "Titanic (Cloud)" }];
    const guest = [CARD_A, CARD_B];

    const res = mergeWatchlistRecords(cloud, guest);
    expect(res.merged).toHaveLength(2);
    expect(res.merged[0]?.title).toBe("Titanic (Cloud)");
    expect(res.toInsert).toHaveLength(1);
    expect(res.toInsert[0]?.subjectId).toBe("200");
  });

  it("merges playback progress keeping the newer updatedAt per title/season/episode", () => {
    const cloud: GuestProgressEntry[] = [
      {
        key: "moviebox:100:s0:e0",
        item: CARD_A,
        positionSeconds: 300,
        durationSeconds: 3600,
        season: 0,
        episode: 0,
        updatedAt: "2026-11-28T10:00:00.000Z",
      },
      {
        key: "moviebox:100:s1:e2",
        item: { ...CARD_A, mediaType: "series" },
        positionSeconds: 900,
        durationSeconds: 2400,
        season: 1,
        episode: 2,
        updatedAt: "2026-11-28T12:00:00.000Z",
      },
    ];

    const guest: GuestProgressEntry[] = [
      {
        key: "moviebox:100:s0:e0",
        item: CARD_A,
        positionSeconds: 650,
        durationSeconds: 3600,
        season: 0,
        episode: 0,
        updatedAt: "2026-11-28T11:30:00.000Z", // newer than cloud 10:00
      },
      {
        key: "moviebox:100:s1:e2",
        item: { ...CARD_A, mediaType: "series" },
        positionSeconds: 120,
        durationSeconds: 2400,
        season: 1,
        episode: 2,
        updatedAt: "2026-11-28T09:00:00.000Z", // older than cloud 12:00
      },
      {
        key: "jsmoviebox:200:s0:e0",
        item: CARD_B,
        positionSeconds: 45,
        durationSeconds: 1800,
        season: 0,
        episode: 0,
        updatedAt: "2026-11-28T12:30:00.000Z",
      },
    ];

    const res = mergeProgressRecords(cloud, guest);
    expect(res.merged).toHaveLength(3);
    expect(res.toUpsert).toHaveLength(2);

    const titanic = res.merged.find((e) => e.key === "moviebox:100:s0:e0");
    expect(titanic?.positionSeconds).toBe(650);

    const ep2 = res.merged.find((e) => e.key === "moviebox:100:s1:e2");
    expect(ep2?.positionSeconds).toBe(900);
  });

  it("merges download history cleanly without duplicating identical transfers", () => {
    const cloud: DownloadHistoryEntry[] = [
      {
        id: "cloud-1",
        provider: "moviebox",
        subjectId: "100",
        mediaType: "movie",
        titleSnapshot: "Titanic",
        qualityLabel: "480p",
        format: "MP4",
        fileName: "Titanic_1997_480p.mp4",
        status: "handed_off",
        startedAt: "2026-11-28T10:00:00.000Z",
      },
    ];
    const guest: DownloadHistoryEntry[] = [
      {
        ...cloud[0]!,
        id: "local-dup",
      },
      {
        id: "local-new",
        provider: "jsmoviebox",
        subjectId: "200",
        mediaType: "movie",
        titleSnapshot: "Inception",
        qualityLabel: "720p",
        format: "MP4",
        fileName: "Inception_720p.mp4",
        status: "completed",
        startedAt: "2026-11-28T11:00:00.000Z",
      },
    ];

    const res = mergeDownloadHistoryRecords(cloud, guest);
    expect(res.merged).toHaveLength(2);
    expect(res.toInsert).toHaveLength(1);
    expect(res.toInsert[0]?.fileName).toBe("Inception_720p.mp4");
  });

  it("validates and merges preferences cleanly", () => {
    const firstTime = mergePreferences(null, {
      preferredQuality: 1080,
      autoplayNext: true,
      playbackSpeed: 1.5,
    });
    expect(firstTime.shouldUpsert).toBe(true);
    expect(firstTime.merged.preferredQuality).toBe(1080);
    expect(firstTime.merged.autoplayNext).toBe(true);
    expect(firstTime.merged.playbackSpeed).toBe(1.5);
  });

  it("rejects open redirect URLs in auth redirect targets", () => {
    expect(sanitizeSafeNextPath("/watchlist?filter=movie")).toBe(
      "/watchlist?filter=movie"
    );
    expect(sanitizeSafeNextPath("https://evil.example/phish")).toBe("/profile");
    expect(sanitizeSafeNextPath("//evil.example/phish")).toBe("/profile");
    expect(sanitizeSafeNextPath("/\\evil.example")).toBe("/profile");
  });
});
