import type { MovieCard } from "@/types/media";
import type { GuestProgressEntry } from "@/components/home/PersonalHomeRails";
import type { PlayerUserPreferences } from "@/lib/playback/progress-store";
import type { DownloadHistoryEntry } from "@/lib/downloads/history-store";

export type UserRole = "user" | "admin";

export interface UserProfileSummary {
  id: string;
  email: string | null;
  displayName: string;
  avatarUrl: string | null;
  emailConfirmed: boolean;
  role: UserRole;
  createdAt?: string;
}

export interface LibrarySnapshotPayload {
  watchlist: MovieCard[];
  watched: MovieCard[];
  progress: GuestProgressEntry[];
  preferences: PlayerUserPreferences;
  downloads: DownloadHistoryEntry[];
}

export interface MergeSummaryResult {
  addedWatchlist: number;
  addedWatched: number;
  mergedProgress: number;
  addedDownloads: number;
  preferencesUpdated: boolean;
}

export type CloudSyncState =
  | "guest"
  | "syncing"
  | "synced"
  | "schema_pending"
  | "error";
