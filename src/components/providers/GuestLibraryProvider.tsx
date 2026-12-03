"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname } from "next/navigation";
import type { MovieCard } from "@/types/media";
import { useToast } from "@/components/ui/ToastProvider";
import {
  GUEST_PROGRESS_KEY,
  type GuestProgressEntry,
} from "@/components/home/PersonalHomeRails";
import {
  DEFAULT_USER_PREFERENCES,
  getUserPreferences,
  readAllPlaybackProgress,
  USER_PREFS_KEY,
  type PlayerUserPreferences,
} from "@/lib/playback/progress-store";
import {
  DOWNLOAD_HISTORY_KEY,
  readDownloadHistory,
  type DownloadHistoryEntry,
} from "@/lib/downloads/history-store";
import type {
  CloudSyncState,
  LibrarySnapshotPayload,
  MergeSummaryResult,
  UserProfileSummary,
} from "@/types/library";

const WATCHLIST_STORAGE_KEY = "chinnuverse_watchlist_v1";
const WATCHED_STORAGE_KEY = "chinnuverse_watched_v1";
const RECENT_SEARCHES_KEY = "chinnuverse_recent_searches_v1";
const MERGED_SESSION_MARKER_PREFIX = "chinnuverse_merged_uid_";

interface SavedWatchlistContextValue {
  isSaved: (id: string) => boolean;
  toggleWatchlist: (item: MovieCard) => void;
}

const SavedWatchlistContext = createContext<SavedWatchlistContextValue | null>(null);

function hasSupabaseAuthCookie(): boolean {
  if (typeof document === "undefined") return false;
  return document.cookie.includes("sb-");
}

interface GuestLibraryContextValue {
  watchlist: MovieCard[];
  isSaved: (id: string) => boolean;
  toggleWatchlist: (item: MovieCard) => void;
  removeFromWatchlist: (id: string) => void;
  watched: MovieCard[];
  isWatched: (id: string) => boolean;
  toggleWatched: (item: MovieCard) => void;
  removeFromWatched: (id: string) => void;
  recentSearches: string[];
  addRecentSearch: (query: string) => void;
  clearRecentSearches: () => void;
  progressEntries: GuestProgressEntry[];
  preferences: PlayerUserPreferences;
  downloadHistory: DownloadHistoryEntry[];
  hydrated: boolean;
  // M8 Auth & Cloud Sync state
  authConfigured: boolean;
  user: { id: string; email: string | null } | null;
  profile: UserProfileSummary | null;
  isAdmin: boolean;
  syncStatus: CloudSyncState;
  lastMergeSummary: MergeSummaryResult | null;
  syncAndMergeNow: (silent?: boolean) => Promise<MergeSummaryResult | null>;
  refreshCloudState: () => Promise<void>;
  updateProfileSettings: (payload: {
    displayName?: string;
    avatarUrl?: string | null;
    preferences?: Partial<PlayerUserPreferences>;
  }) => Promise<{ ok: boolean; error?: string }>;
  clearLibraryScope: (
    scope: "watchlist" | "watched" | "progress" | "downloads"
  ) => Promise<void>;
  signOut: () => Promise<void>;
}

const GuestLibraryContext = createContext<GuestLibraryContextValue | null>(null);

function readJsonArray<T>(key: string): T[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

export function GuestLibraryProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { toast } = useToast();
  const [watchlist, setWatchlist] = useState<MovieCard[]>([]);
  const [watched, setWatched] = useState<MovieCard[]>([]);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [progressEntries, setProgressEntries] = useState<GuestProgressEntry[]>([]);
  const [preferences, setPreferences] = useState<PlayerUserPreferences>(
    DEFAULT_USER_PREFERENCES
  );
  const [downloadHistory, setDownloadHistory] = useState<DownloadHistoryEntry[]>([]);
  const [hydrated, setHydrated] = useState(false);

  const [user, setUser] = useState<{ id: string; email: string | null } | null>(
    null
  );
  const [profile, setProfile] = useState<UserProfileSummary | null>(null);
  const [syncStatus, setSyncStatus] = useState<CloudSyncState>("guest");
  const [lastMergeSummary, setLastMergeSummary] =
    useState<MergeSummaryResult | null>(null);

  const userRef = useRef(user);
  userRef.current = user;
  const cloudDownloadIdMapRef = useRef<Map<string, string>>(new Map());

  const persistJson = useCallback((key: string, value: unknown) => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore quota errors
    }
  }, []);

  const applyCloudSnapshot = useCallback(
    (snapshot: LibrarySnapshotPayload) => {
      setWatchlist(snapshot.watchlist);
      setWatched(snapshot.watched);
      setProgressEntries(snapshot.progress);
      setPreferences(snapshot.preferences);
      setDownloadHistory(snapshot.downloads);

      persistJson(WATCHLIST_STORAGE_KEY, snapshot.watchlist);
      persistJson(WATCHED_STORAGE_KEY, snapshot.watched);
      persistJson(GUEST_PROGRESS_KEY, snapshot.progress);
      persistJson(USER_PREFS_KEY, snapshot.preferences);
      persistJson(DOWNLOAD_HISTORY_KEY, snapshot.downloads);

      window.dispatchEvent(
        new CustomEvent("chinnuverse:progress-updated", {
          detail: { action: "cloud-sync" },
        })
      );
      window.dispatchEvent(
        new CustomEvent("chinnuverse:downloads-updated", {
          detail: { action: "cloud-sync" },
        })
      );
    },
    [persistJson]
  );

  // Hydrate initial local guest stores once
  useEffect(() => {
    setWatchlist(readJsonArray<MovieCard>(WATCHLIST_STORAGE_KEY));
    setWatched(readJsonArray<MovieCard>(WATCHED_STORAGE_KEY));
    setRecentSearches(readJsonArray<string>(RECENT_SEARCHES_KEY));
    setProgressEntries(readAllPlaybackProgress());
    setPreferences(getUserPreferences());
    setDownloadHistory(readDownloadHistory());
    setHydrated(true);
  }, []);

  // Listen to playback-progress, preferences, and downloads custom events
  useEffect(() => {
    const onProgressEvent = (ev: Event) => {
      setProgressEntries(readAllPlaybackProgress());
      const detail = (ev as CustomEvent).detail as
        | {
            action?: string;
            entry?: GuestProgressEntry;
            provider?: string;
            subjectId?: string;
            season?: number;
            episode?: number;
          }
        | undefined;
      if (!userRef.current || !detail || detail.action === "cloud-sync") return;

      if (detail.action === "upsert" && detail.entry) {
        const e = detail.entry;
        void fetch("/api/library/progress", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            provider: e.item.provider,
            subjectId: e.item.subjectId,
            detailPath: e.item.detailPath,
            mediaType: e.item.mediaType,
            title: e.item.title,
            posterUrl: e.item.posterUrl,
            season: e.season ?? 0,
            episode: e.episode ?? 0,
            positionSeconds: e.positionSeconds,
            durationSeconds: e.durationSeconds,
            completed: Boolean(e.completed),
          }),
        }).catch(() => {});
      } else if (
        detail.action === "delete" &&
        detail.provider &&
        detail.subjectId
      ) {
        const qs = new URLSearchParams({
          provider: detail.provider,
          subjectId: detail.subjectId,
          season: String(detail.season ?? 0),
          episode: String(detail.episode ?? 0),
        });
        void fetch(`/api/library/progress?${qs.toString()}`, {
          method: "DELETE",
        }).catch(() => {});
      }
    };

    const onPrefsEvent = (ev: Event) => {
      const nextPrefs = (ev as CustomEvent).detail?.preferences as
        | PlayerUserPreferences
        | undefined;
      if (!nextPrefs) return;
      setPreferences(nextPrefs);
      if (userRef.current) {
        void fetch("/api/profile", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ preferences: nextPrefs }),
        }).catch(() => {});
      }
    };

    const onDownloadsEvent = (ev: Event) => {
      setDownloadHistory(readDownloadHistory());
      const detail = (ev as CustomEvent).detail as
        | { action?: string; entry?: DownloadHistoryEntry; id?: string }
        | undefined;
      if (!userRef.current || !detail || detail.action === "cloud-sync") return;

      if (detail.action === "insert" && detail.entry) {
        const entry = detail.entry;
        void fetch("/api/library/downloads", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            provider: entry.provider,
            subjectId: entry.subjectId,
            detailPath: entry.detailPath,
            mediaType: entry.mediaType,
            titleSnapshot: entry.titleSnapshot,
            season: entry.season,
            episode: entry.episode,
            qualityLabel: entry.qualityLabel,
            format: entry.format,
            sizeBytes: entry.sizeBytes,
            fileName: entry.fileName,
            status: entry.status,
            errorCode: entry.errorCode,
          }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((data: { id?: string } | null) => {
            if (data?.id) {
              cloudDownloadIdMapRef.current.set(entry.id, data.id);
            }
          })
          .catch(() => {});
      } else if (detail.action === "update" && detail.entry) {
        const cloudId = cloudDownloadIdMapRef.current.get(detail.entry.id);
        if (cloudId) {
          void fetch("/api/library/downloads", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              id: cloudId,
              status: detail.entry.status,
              errorCode: detail.entry.errorCode,
            }),
          }).catch(() => {});
        }
      }
    };

    window.addEventListener("chinnuverse:progress-updated", onProgressEvent);
    window.addEventListener("chinnuverse:preferences-updated", onPrefsEvent);
    window.addEventListener("chinnuverse:downloads-updated", onDownloadsEvent);

    return () => {
      window.removeEventListener("chinnuverse:progress-updated", onProgressEvent);
      window.removeEventListener("chinnuverse:preferences-updated", onPrefsEvent);
      window.removeEventListener("chinnuverse:downloads-updated", onDownloadsEvent);
    };
  }, []);

  const syncAndMergeNow = useCallback(
    async (silent = false): Promise<MergeSummaryResult | null> => {
      if (!userRef.current) {
        try {
          const { createSupabaseBrowserClient } = await import("@/lib/supabase/client");
          const supabase = createSupabaseBrowserClient();
          if (supabase) {
            const { data } = await supabase.auth.getUser();
            if (data.user) {
              const nextUser = {
                id: data.user.id,
                email: data.user.email ?? null,
              };
              userRef.current = nextUser;
              setUser(nextUser);
            }
          }
        } catch {
          // Ignore transient auth check error
        }
      }
      if (!userRef.current) return null;
      setSyncStatus("syncing");
      try {
        const res = await fetch("/api/library/merge", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            watchlist: readJsonArray<MovieCard>(WATCHLIST_STORAGE_KEY),
            watched: readJsonArray<MovieCard>(WATCHED_STORAGE_KEY),
            progress: readAllPlaybackProgress(),
            downloads: readDownloadHistory(),
            preferences: getUserPreferences(),
          }),
        });
        const json = (await res.json()) as {
          summary?: MergeSummaryResult;
          snapshot?: LibrarySnapshotPayload;
          code?: string;
        };

        if (!res.ok) {
          setSyncStatus(json.code === "SCHEMA_PENDING" ? "schema_pending" : "error");
          return null;
        }

        if (json.snapshot) applyCloudSnapshot(json.snapshot);
        if (json.summary) {
          setLastMergeSummary(json.summary);
          const totalMerged =
            json.summary.addedWatchlist +
            json.summary.addedWatched +
            json.summary.mergedProgress +
            json.summary.addedDownloads;
          if (!silent && totalMerged > 0) {
            toast({
              title: "Library synced to your account",
              description: `Merged ${json.summary.addedWatchlist} watchlist, ${json.summary.addedWatched} watched, and ${json.summary.mergedProgress} progress items.`,
              tone: "success",
            });
          }
        }
        setSyncStatus("synced");
        return json.summary ?? null;
      } catch {
        setSyncStatus("error");
        return null;
      }
    },
    [applyCloudSnapshot, toast]
  );

  const refreshCloudState = useCallback(async () => {
    if (!userRef.current) return;
    setSyncStatus("syncing");
    try {
      const res = await fetch("/api/library/sync", { cache: "no-store" });
      const json = (await res.json()) as {
        profile?: UserProfileSummary;
        snapshot?: LibrarySnapshotPayload;
        code?: string;
      };
      if (!res.ok) {
        setSyncStatus(json.code === "SCHEMA_PENDING" ? "schema_pending" : "error");
        return;
      }
      if (json.profile) setProfile(json.profile);
      if (json.snapshot) applyCloudSnapshot(json.snapshot);
      setSyncStatus("synced");
    } catch {
      setSyncStatus("error");
    }
  }, [applyCloudSnapshot]);

  const pathname = usePathname();
  const supabaseInitRef = useRef(false);

  // Lazy-load Supabase browser client ONLY when an auth session cookie exists or user visits /auth/*
  // so anonymous guests on mobile avoid parsing ~267 KB of auth SDK JS on initial load.
  useEffect(() => {
    const isAuthRoute = Boolean(pathname?.startsWith("/auth/"));
    if (!isAuthRoute && !hasSupabaseAuthCookie()) return;
    if (supabaseInitRef.current) return;

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
    if (!url || !anonKey) return;

    let active = true;
    let unsubscribe: (() => void) | null = null;

    const handleSessionUser = async (
      sbUser: { id: string; email?: string | null } | null,
      forceMerge = false
    ) => {
      if (!active) return;
      if (!sbUser) {
        setUser(null);
        userRef.current = null;
        setProfile(null);
        setSyncStatus("guest");
        return;
      }

      const nextUser = { id: sbUser.id, email: sbUser.email ?? null };
      setUser(nextUser);
      userRef.current = nextUser;

      const mergedMarker = `${MERGED_SESSION_MARKER_PREFIX}${sbUser.id}`;
      const alreadyMerged = sessionStorage.getItem(mergedMarker) === "1";

      try {
        const pRes = await fetch("/api/profile", { cache: "no-store" });
        if (pRes.ok) {
          const pData = (await pRes.json()) as {
            profile?: UserProfileSummary;
            schemaPending?: boolean;
          };
          if (active && pData.profile) setProfile(pData.profile);
          if (pData.schemaPending) {
            if (active) setSyncStatus("schema_pending");
            return;
          }
        }
      } catch {
        // Ignore transient fetch issue
      }

      if (forceMerge || !alreadyMerged) {
        const summary = await syncAndMergeNow(false);
        if (summary) {
          try {
            sessionStorage.setItem(mergedMarker, "1");
          } catch {
            // Ignore
          }
        }
      } else {
        await refreshCloudState();
      }
    };

    void import("@/lib/supabase/client").then(({ createSupabaseBrowserClient }) => {
      if (!active) return;
      const supabase = createSupabaseBrowserClient();
      if (!supabase) return;
      supabaseInitRef.current = true;

      void supabase.auth.getUser().then(({ data }) => {
        void handleSessionUser(data.user ?? null, false);
      });

      const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
        if (event === "SIGNED_IN") {
          void handleSessionUser(session?.user ?? null, true);
        } else if (event === "SIGNED_OUT") {
          void handleSessionUser(null, false);
        } else if (event === "TOKEN_REFRESHED" || event === "USER_UPDATED") {
          void handleSessionUser(session?.user ?? null, false);
        }
      });
      unsubscribe = () => sub.subscription.unsubscribe();
    });

    return () => {
      active = false;
      unsubscribe?.();
      supabaseInitRef.current = false;
    };
  }, [pathname, refreshCloudState, syncAndMergeNow]);

  const savedIdSet = useMemo(
    () => new Set(watchlist.map((item) => item.id)),
    [watchlist]
  );

  const isSaved = useCallback(
    (id: string) => savedIdSet.has(id),
    [savedIdSet]
  );

  const watchlistRef = useRef(watchlist);
  watchlistRef.current = watchlist;

  const toggleWatchlist = useCallback(
    (item: MovieCard) => {
      const current = watchlistRef.current;
      const exists = current.some((w) => w.id === item.id);
      const next = exists
        ? current.filter((w) => w.id !== item.id)
        : [item, ...current];
      setWatchlist(next);
      persistJson(WATCHLIST_STORAGE_KEY, next);
      toast({
        title: exists ? "Removed from Watchlist" : "Added to Watchlist",
        description: item.title,
        tone: exists ? "info" : "success",
      });

      if (userRef.current) {
        if (exists) {
          const qs = new URLSearchParams({
            provider: item.provider,
            subjectId: item.subjectId,
          });
          void fetch(`/api/library/watchlist?${qs.toString()}`, {
            method: "DELETE",
          }).catch(() => {});
        } else {
          void fetch("/api/library/watchlist", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(item),
          }).catch(() => {});
        }
      }
    },
    [persistJson, toast]
  );

  const removeFromWatchlist = useCallback(
    (id: string) => {
      const current = watchlistRef.current;
      const target = current.find((w) => w.id === id);
      const next = current.filter((w) => w.id !== id);
      setWatchlist(next);
      persistJson(WATCHLIST_STORAGE_KEY, next);
      if (userRef.current && target) {
        const qs = new URLSearchParams({
          provider: target.provider,
          subjectId: target.subjectId,
        });
        void fetch(`/api/library/watchlist?${qs.toString()}`, {
          method: "DELETE",
        }).catch(() => {});
      }
    },
    [persistJson]
  );

  const watchedIdSet = useMemo(
    () => new Set(watched.map((item) => item.id)),
    [watched]
  );

  const isWatched = useCallback(
    (id: string) => watchedIdSet.has(id),
    [watchedIdSet]
  );

  const watchedRef = useRef(watched);
  watchedRef.current = watched;

  const toggleWatched = useCallback(
    (item: MovieCard) => {
      const current = watchedRef.current;
      const exists = current.some((w) => w.id === item.id);
      const next = exists
        ? current.filter((w) => w.id !== item.id)
        : [item, ...current];
      setWatched(next);
      persistJson(WATCHED_STORAGE_KEY, next);
      toast({
        title: exists ? "Removed from Watched" : "Marked as Watched",
        description: item.title,
        tone: exists ? "info" : "success",
      });

      if (userRef.current) {
        if (exists) {
          const qs = new URLSearchParams({
            provider: item.provider,
            subjectId: item.subjectId,
          });
          void fetch(`/api/library/watched?${qs.toString()}`, {
            method: "DELETE",
          }).catch(() => {});
        } else {
          void fetch("/api/library/watched", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(item),
          }).catch(() => {});
        }
      }
    },
    [persistJson, toast]
  );

  const removeFromWatched = useCallback(
    (id: string) => {
      const current = watchedRef.current;
      const target = current.find((w) => w.id === id);
      const next = current.filter((w) => w.id !== id);
      setWatched(next);
      persistJson(WATCHED_STORAGE_KEY, next);
      if (userRef.current && target) {
        const qs = new URLSearchParams({
          provider: target.provider,
          subjectId: target.subjectId,
        });
        void fetch(`/api/library/watched?${qs.toString()}`, {
          method: "DELETE",
        }).catch(() => {});
      }
    },
    [persistJson]
  );

  const addRecentSearch = useCallback(
    (query: string) => {
      const cleaned = query.trim();
      if (!cleaned) return;
      const next = [
        cleaned,
        ...recentSearches.filter(
          (q) => q.toLowerCase() !== cleaned.toLowerCase()
        ),
      ].slice(0, 8);
      setRecentSearches(next);
      persistJson(RECENT_SEARCHES_KEY, next);
    },
    [recentSearches, persistJson]
  );

  const clearRecentSearches = useCallback(() => {
    setRecentSearches([]);
    persistJson(RECENT_SEARCHES_KEY, []);
  }, [persistJson]);

  const updateProfileSettings = useCallback(
    async (payload: {
      displayName?: string;
      avatarUrl?: string | null;
      preferences?: Partial<PlayerUserPreferences>;
    }) => {
      if (payload.preferences) {
        const nextPrefs = { ...preferences, ...payload.preferences };
        setPreferences(nextPrefs);
        persistJson(USER_PREFS_KEY, nextPrefs);
      }
      if (!userRef.current) {
        return { ok: true };
      }
      try {
        const res = await fetch("/api/profile", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const json = (await res.json()) as {
          profile?: UserProfileSummary;
          preferences?: PlayerUserPreferences;
          error?: string;
        };
        if (!res.ok) {
          return { ok: false, error: json.error || "Update failed" };
        }
        if (json.profile) setProfile(json.profile);
        if (json.preferences) {
          setPreferences(json.preferences);
          persistJson(USER_PREFS_KEY, json.preferences);
        }
        return { ok: true };
      } catch {
        return { ok: false, error: "Network error while saving settings" };
      }
    },
    [preferences, persistJson]
  );

  const clearLibraryScope = useCallback(
    async (scope: "watchlist" | "watched" | "progress" | "downloads") => {
      if (scope === "watchlist") {
        setWatchlist([]);
        persistJson(WATCHLIST_STORAGE_KEY, []);
      } else if (scope === "watched") {
        setWatched([]);
        persistJson(WATCHED_STORAGE_KEY, []);
      } else if (scope === "progress") {
        setProgressEntries([]);
        persistJson(GUEST_PROGRESS_KEY, []);
        window.dispatchEvent(
          new CustomEvent("chinnuverse:progress-updated", {
            detail: { action: "cloud-sync" },
          })
        );
      } else if (scope === "downloads") {
        setDownloadHistory([]);
        localStorage.removeItem(DOWNLOAD_HISTORY_KEY);
        window.dispatchEvent(
          new CustomEvent("chinnuverse:downloads-updated", {
            detail: { action: "cloud-sync" },
          })
        );
      }

      if (userRef.current) {
        await fetch(`/api/library/sync?scope=${scope}`, {
          method: "DELETE",
        }).catch(() => {});
      }
    },
    [persistJson]
  );

  const signOut = useCallback(async () => {
    try {
      const { createSupabaseBrowserClient } = await import("@/lib/supabase/client");
      const supabase = createSupabaseBrowserClient();
      if (supabase) {
        await supabase.auth.signOut().catch(() => {});
      }
    } catch {
      // Ignore
    }
    await fetch("/api/auth/sign-out", { method: "POST" }).catch(() => {});
    if (userRef.current?.id) {
      try {
        sessionStorage.removeItem(
          `${MERGED_SESSION_MARKER_PREFIX}${userRef.current.id}`
        );
      } catch {
        // Ignore
      }
    }
    setUser(null);
    userRef.current = null;
    setProfile(null);
    setSyncStatus("guest");
    toast({ title: "Signed out", tone: "info" });
  }, [toast]);

  const authConfigured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

  const savedWatchlistValue = useMemo<SavedWatchlistContextValue>(
    () => ({ isSaved, toggleWatchlist }),
    [isSaved, toggleWatchlist]
  );

  const contextValue = useMemo<GuestLibraryContextValue>(
    () => ({
      watchlist,
      isSaved,
      toggleWatchlist,
      removeFromWatchlist,
      watched,
      isWatched,
      toggleWatched,
      removeFromWatched,
      recentSearches,
      addRecentSearch,
      clearRecentSearches,
      progressEntries,
      preferences,
      downloadHistory,
      hydrated,
      authConfigured,
      user,
      profile,
      isAdmin: profile?.role === "admin",
      syncStatus,
      lastMergeSummary,
      syncAndMergeNow,
      refreshCloudState,
      updateProfileSettings,
      clearLibraryScope,
      signOut,
    }),
    [
      watchlist,
      isSaved,
      toggleWatchlist,
      removeFromWatchlist,
      watched,
      isWatched,
      toggleWatched,
      removeFromWatched,
      recentSearches,
      addRecentSearch,
      clearRecentSearches,
      progressEntries,
      preferences,
      downloadHistory,
      hydrated,
      authConfigured,
      user,
      profile,
      syncStatus,
      lastMergeSummary,
      syncAndMergeNow,
      refreshCloudState,
      updateProfileSettings,
      clearLibraryScope,
      signOut,
    ]
  );

  return (
    <GuestLibraryContext.Provider value={contextValue}>
      <SavedWatchlistContext.Provider value={savedWatchlistValue}>
        {children}
      </SavedWatchlistContext.Provider>
    </GuestLibraryContext.Provider>
  );
}

export function useSavedWatchlist(): SavedWatchlistContextValue {
  const ctx = useContext(SavedWatchlistContext);
  if (!ctx) {
    return {
      isSaved: () => false,
      toggleWatchlist: () => {},
    };
  }
  return ctx;
}

export function useGuestLibrary(): GuestLibraryContextValue {
  const ctx = useContext(GuestLibraryContext);
  if (!ctx) {
    return {
      watchlist: [],
      isSaved: () => false,
      toggleWatchlist: () => {},
      removeFromWatchlist: () => {},
      watched: [],
      isWatched: () => false,
      toggleWatched: () => {},
      removeFromWatched: () => {},
      recentSearches: [],
      addRecentSearch: () => {},
      clearRecentSearches: () => {},
      progressEntries: [],
      preferences: DEFAULT_USER_PREFERENCES,
      downloadHistory: [],
      hydrated: false,
      authConfigured: false,
      user: null,
      profile: null,
      isAdmin: false,
      syncStatus: "guest",
      lastMergeSummary: null,
      syncAndMergeNow: async () => null,
      refreshCloudState: async () => {},
      updateProfileSettings: async () => ({ ok: false }),
      clearLibraryScope: async () => {},
      signOut: async () => {},
    };
  }
  return ctx;
}
