import { sanitizeFilenameSegment } from "@/lib/utils";
import type { MediaType, ProviderKey } from "@/types/media";

export const DOWNLOAD_HISTORY_KEY = "chinnuverse_download_history_v1";
export const LARGE_FILE_WARNING_BYTES = 500 * 1024 * 1024; // 500 MB
export const IN_BROWSER_BLOB_LIMIT_BYTES = 250 * 1024 * 1024; // 250 MB

export type DownloadStatus =
  | "started"
  | "downloading"
  | "handed_off"
  | "completed"
  | "failed"
  | "cancelled";

export interface DownloadHistoryEntry {
  id: string;
  provider: ProviderKey;
  subjectId: string;
  detailPath?: string;
  mediaType: MediaType;
  titleSnapshot: string;
  season?: number;
  episode?: number;
  qualityLabel: string;
  format: string;
  sizeBytes?: number;
  fileName: string;
  status: DownloadStatus;
  startedAt: string;
  completedAt?: string;
  errorCode?: string;
}

export function formatBytes(bytes?: number | null): string | null {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return null;
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(2)} GB`;
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${Math.round(mb)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

export function buildSanitizedDownloadFilename(params: {
  title: string;
  year?: number;
  mediaType: MediaType;
  season?: number;
  episode?: number;
  qualityLabel: string;
  format?: string;
}): string {
  const safeTitle = sanitizeFilenameSegment(params.title);
  const yearPart =
    params.year && params.year > 1880 ? `_${params.year}` : "";
  const epPart =
    params.mediaType === "series" && params.season && params.episode
      ? `_S${String(params.season).padStart(2, "0")}E${String(
          params.episode
        ).padStart(2, "0")}`
      : "";
  const qualityPart = sanitizeFilenameSegment(params.qualityLabel);
  const ext = (params.format || "mp4")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "") || "mp4";

  return `${safeTitle}${yearPart}${epPart}_${qualityPart}.${ext}`;
}

export function readDownloadHistory(): DownloadHistoryEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(DOWNLOAD_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function recordDownloadHistory(
  entry: Omit<DownloadHistoryEntry, "id" | "startedAt"> & {
    id?: string;
    startedAt?: string;
  }
): DownloadHistoryEntry {
  const full: DownloadHistoryEntry = {
    ...entry,
    id:
      entry.id ||
      `dl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    startedAt: entry.startedAt || new Date().toISOString(),
  };

  if (typeof window !== "undefined") {
    try {
      const prev = readDownloadHistory().filter((row) => row.id !== full.id);
      const next = [full, ...prev].slice(0, 80);
      localStorage.setItem(DOWNLOAD_HISTORY_KEY, JSON.stringify(next));
      window.dispatchEvent(
        new CustomEvent("chinnuverse:downloads-updated", {
          detail: { action: "insert", entry: full },
        })
      );
    } catch {
      // Ignore storage failures
    }
  }
  return full;
}

export function updateDownloadHistoryStatus(
  id: string,
  status: DownloadStatus,
  errorCode?: string
): void {
  if (typeof window === "undefined") return;
  try {
    const prev = readDownloadHistory();
    let updatedEntry: DownloadHistoryEntry | undefined;
    const next = prev.map((row) => {
      if (row.id !== id) return row;
      updatedEntry = {
        ...row,
        status,
        errorCode,
        completedAt:
          status === "completed" || status === "handed_off"
            ? new Date().toISOString()
            : row.completedAt,
      };
      return updatedEntry;
    });
    localStorage.setItem(DOWNLOAD_HISTORY_KEY, JSON.stringify(next));
    if (updatedEntry) {
      window.dispatchEvent(
        new CustomEvent("chinnuverse:downloads-updated", {
          detail: { action: "update", entry: updatedEntry },
        })
      );
    }
  } catch {
    // Ignore
  }
}

export function removeDownloadHistoryItem(id: string): void {
  if (typeof window === "undefined") return;
  try {
    const next = readDownloadHistory().filter((row) => row.id !== id);
    localStorage.setItem(DOWNLOAD_HISTORY_KEY, JSON.stringify(next));
    window.dispatchEvent(
      new CustomEvent("chinnuverse:downloads-updated", {
        detail: { action: "delete", id },
      })
    );
  } catch {
    // Ignore
  }
}

export function clearDownloadHistory(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(DOWNLOAD_HISTORY_KEY);
    window.dispatchEvent(
      new CustomEvent("chinnuverse:downloads-updated", {
        detail: { action: "clear" },
      })
    );
  } catch {
    // Ignore
  }
}
