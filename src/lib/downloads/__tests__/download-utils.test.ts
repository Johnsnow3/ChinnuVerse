// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import {
  buildSanitizedDownloadFilename,
  clearDownloadHistory,
  DOWNLOAD_HISTORY_KEY,
  formatBytes,
  readDownloadHistory,
  recordDownloadHistory,
  updateDownloadHistoryStatus,
} from "../history-store";

describe("M7 download filename sanitizer and history store", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("builds safe filenames for movies and series episodes", () => {
    expect(
      buildSanitizedDownloadFilename({
        title: "../../Titanic: Director's Cut? <HD>",
        year: 1997,
        mediaType: "movie",
        qualityLabel: "720p",
        format: "MP4",
      })
    ).toBe("Titanic_Director's_Cut_HD_1997_720p.mp4");

    expect(
      buildSanitizedDownloadFilename({
        title: "Breaking Bad",
        year: 2008,
        mediaType: "series",
        season: 1,
        episode: 4,
        qualityLabel: "480p",
        format: "MP4",
      })
    ).toBe("Breaking_Bad_2008_S01E04_480p.mp4");
  });

  it("formats accurate file sizes and returns null for unknown sizes", () => {
    expect(formatBytes(undefined)).toBeNull();
    expect(formatBytes(0)).toBeNull();
    expect(formatBytes(434_972_896)).toBe("415 MB");
    expect(formatBytes(2_097_433_997)).toBe("1.95 GB");
  });

  it("persists download history metadata without storing signed URLs", () => {
    const entry = recordDownloadHistory({
      provider: "moviebox",
      subjectId: "5390197429792821032",
      mediaType: "movie",
      titleSnapshot: "Titanic",
      qualityLabel: "480p",
      format: "MP4",
      sizeBytes: 874_797_261,
      fileName: "Titanic_1997_480p.mp4",
      status: "started",
    });

    updateDownloadHistoryStatus(entry.id, "handed_off");
    const rows = readDownloadHistory();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.status).toBe("handed_off");
    const serialized = localStorage.getItem(DOWNLOAD_HISTORY_KEY) || "";
    expect(serialized).not.toContain("sign=");
    expect(serialized).not.toContain("https://");

    clearDownloadHistory();
    expect(readDownloadHistory()).toHaveLength(0);
  });
});
