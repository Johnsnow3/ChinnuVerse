"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type HlsType from "hls.js";
import type shakaType from "shaka-player/dist/shaka-player.compiled";
import {
  fetchAndNormalizeDirectV1Catalogue,
  getBrowserV1KnownChannelIds,
  getCachedBrowserV1Catalogue,
  normalizeV1StreamResolution,
} from "@/lib/live-tv/catalog-normalizer";
import {
  isDashManifestUrl,
  isHlsManifestUrl,
  isValidLiveTvChannelId,
  LIVE_TV_API_ORIGIN,
  validateLiveTvMediaUrl,
} from "@/lib/live-tv/security";
import type {
  LiveTvApiVersion,
  LiveTvQualityOption,
  LiveTvStage,
  LiveTvStreamResolution,
} from "@/types/live-tv";

const ZOOM_STEPS = [1, 1.15, 1.3] as const;
const MAX_TOKEN_RE_RESOLVE_ATTEMPTS = 1;
const TRANSIENT_BACKOFF_DELAYS_MS = [800, 1800] as const;
const MIN_DVR_WINDOW_SECONDS = 12;

export interface LiveTvServerChoice {
  key: string;
  label: string;
}

export interface LiveTvResolvedChannelMeta {
  id: string;
  name: string;
  category?: string;
  language?: string;
  logoUrl?: string;
  version: LiveTvApiVersion;
}

export interface UseLiveTvPlayerOptions {
  channelId: string;
  version: LiveTvApiVersion;
}

export interface UseLiveTvPlayerResult {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  stageContainerRef: React.RefObject<HTMLDivElement | null>;
  stage: LiveTvStage;
  statusText: string;
  errorMessage: string | null;
  unavailableReason?: LiveTvStreamResolution["unavailableReason"];
  resolvedMeta: LiveTvResolvedChannelMeta | null;
  qualities: LiveTvQualityOption[];
  selectedQualityId: string;
  activeQualityLabel: string;
  servers: LiveTvServerChoice[];
  selectedServerKey: string | null;
  isPlaying: boolean;
  isMuted: boolean;
  mutedByAutoplayPolicy: boolean;
  volume: number;
  isFullscreen: boolean;
  zoom: number;
  canZoomIn: boolean;
  canZoomOut: boolean;
  isSeekableLive: boolean;
  seekStart: number;
  seekEnd: number;
  currentTime: number;
  behindLiveSeconds: number;
  isAtLiveEdge: boolean;
  togglePlay: () => Promise<void>;
  toggleMute: () => void;
  setVolume: (nextVolume: number) => void;
  selectQuality: (qualityId: string) => void;
  selectServer: (serverKey: string) => void;
  seekTo: (seconds: number) => void;
  goLive: () => Promise<void>;
  reloadStream: () => void;
  zoomIn: () => void;
  zoomOut: () => void;
  resetZoom: () => void;
  toggleFullscreen: () => Promise<void>;
}

interface RawQualityTrack {
  id: string;
  height?: number;
  bitrate?: number;
}

export function deduplicateQualityOptions(
  rawTracks: RawQualityTrack[]
): LiveTvQualityOption[] {
  const withHeight = rawTracks.filter(
    (t) => typeof t.height === "number" && t.height > 0
  );

  const deduped: LiveTvQualityOption[] = [];

  if (withHeight.length > 0) {
    const bestByHeight = new Map<number, RawQualityTrack>();
    for (const track of withHeight) {
      const h = track.height as number;
      const existing = bestByHeight.get(h);
      if (!existing || (track.bitrate ?? 0) > (existing.bitrate ?? 0)) {
        bestByHeight.set(h, track);
      }
    }
    const sorted = Array.from(bestByHeight.entries()).sort((a, b) => b[0] - a[0]);
    for (const [height, track] of sorted) {
      deduped.push({
        id: track.id,
        label: `${height}p`,
        height,
        bitrate: track.bitrate,
      });
    }
  } else {
    const bestByKbps = new Map<number, RawQualityTrack>();
    for (const track of rawTracks) {
      if (typeof track.bitrate === "number" && track.bitrate > 0) {
        const kbps = Math.max(1, Math.round(track.bitrate / 1000));
        if (!bestByKbps.has(kbps)) {
          bestByKbps.set(kbps, track);
        }
      }
    }
    const sorted = Array.from(bestByKbps.entries()).sort((a, b) => b[0] - a[0]);
    for (const [kbps, track] of sorted) {
      const label =
        kbps >= 1000 ? `${(kbps / 1000).toFixed(1)} Mbps` : `${kbps} kbps`;
      deduped.push({
        id: track.id,
        label,
        bitrate: track.bitrate,
      });
    }
  }

  return [{ id: "auto", label: "Auto" }, ...deduped];
}

function getStageStatusText(stage: LiveTvStage): string {
  switch (stage) {
    case "listed":
      return "Preparing channel…";
    case "resolving":
      return "Resolving live stream…";
    case "resolved":
      return "Stream resolved…";
    case "connecting":
      return "Connecting to channel…";
    case "loading":
      return "Loading manifest…";
    case "manifest_loaded":
      return "Starting playback…";
    case "buffering":
      return "Buffering…";
    case "reconnecting":
      return "Reconnecting…";
    case "paused":
      return "Paused";
    case "playing":
      return "Live";
    case "unavailable":
      return "Channel temporarily unavailable";
    case "unsupported":
      return "Stream format not supported in this browser";
    case "error":
      return "Unable to load live stream";
  }
}

export function useLiveTvPlayer({
  channelId,
  version,
}: UseLiveTvPlayerOptions): UseLiveTvPlayerResult {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);

  // Sensitive media state (signed URLs & ClearKey secrets) stays exclusively in refs.
  const resolutionRef = useRef<LiveTvStreamResolution | null>(null);
  const hlsRef = useRef<HlsType | null>(null);
  const shakaRef = useRef<shakaType.Player | null>(null);
  const fetchAbortRef = useRef<AbortController | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const healthyTimerRef = useRef<number | null>(null);
  const sessionTokenRef = useRef(0);
  const reResolveCountRef = useRef(0);
  const transientRetryCountRef = useRef(0);
  const shakaVariantMapRef = useRef<Map<string, shakaType.extern.Track>>(new Map());
  const sourceQueueRef = useRef<
    Array<{ url: string; kind: "dash" | "hls"; serverKey?: string }>
  >([]);
  const sourceCursorRef = useRef(0);
  const mediaRecoveryTriedRef = useRef(false);

  const [reloadNonce, setReloadNonce] = useState(0);
  const [stage, setStage] = useState<LiveTvStage>("resolving");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [unavailableReason, setUnavailableReason] =
    useState<LiveTvStreamResolution["unavailableReason"]>(undefined);
  const [resolvedMeta, setResolvedMeta] = useState<LiveTvResolvedChannelMeta | null>(
    null
  );
  const [qualities, setQualities] = useState<LiveTvQualityOption[]>([
    { id: "auto", label: "Auto" },
  ]);
  const [selectedQualityId, setSelectedQualityId] = useState("auto");
  const [autoDetectedHeight, setAutoDetectedHeight] = useState<number | null>(null);
  const [servers, setServers] = useState<LiveTvServerChoice[]>([]);
  const [selectedServerKey, setSelectedServerKey] = useState<string | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [mutedByAutoplayPolicy, setMutedByAutoplayPolicy] = useState(false);
  const [volume, setVolumeState] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [zoomIndex, setZoomIndex] = useState(0);

  const [isSeekableLive, setIsSeekableLive] = useState(false);
  const [seekStart, setSeekStart] = useState(0);
  const [seekEnd, setSeekEnd] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);

  const preferredServerKeyRef = useRef<string | null>(null);
  const volumeRef = useRef(1);
  const isMutedRef = useRef(false);

  const clearTimers = useCallback(() => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (healthyTimerRef.current !== null) {
      window.clearTimeout(healthyTimerRef.current);
      healthyTimerRef.current = null;
    }
  }, []);

  const destroyMediaEngine = useCallback(async () => {
    clearTimers();
    shakaVariantMapRef.current.clear();

    if (hlsRef.current) {
      try {
        hlsRef.current.destroy();
      } catch {
        // Ignore teardown errors
      }
      hlsRef.current = null;
    }

    if (shakaRef.current) {
      const shakaInstance = shakaRef.current;
      shakaRef.current = null;
      try {
        await shakaInstance.destroy();
      } catch {
        // Ignore teardown errors
      }
    }

    const video = videoRef.current;
    if (video) {
      try {
        video.pause();
        video.removeAttribute("src");
        video.load();
      } catch {
        // Ignore DOM reset errors in jsdom/browser
      }
    }
  }, [clearTimers]);

  const updateSeekableMetrics = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;

    try {
      const seekable = video.seekable;
      if (seekable && seekable.length > 0) {
        const start = seekable.start(0);
        const end = seekable.end(seekable.length - 1);
        const span = end - start;
        if (
          Number.isFinite(start) &&
          Number.isFinite(end) &&
          Number.isFinite(span) &&
          span >= MIN_DVR_WINDOW_SECONDS
        ) {
          setIsSeekableLive(true);
          setSeekStart(start);
          setSeekEnd(end);
          setCurrentTime(video.currentTime);
          return;
        }
      }
    } catch {
      // Fall back cleanly if browser throws on empty TimeRanges
    }

    setIsSeekableLive(false);
    setSeekStart(0);
    setSeekEnd(0);
    setCurrentTime(video.currentTime || 0);
  }, []);

  const attemptVideoPlay = useCallback(
    async (video: HTMLVideoElement, token: number) => {
      if (token !== sessionTokenRef.current) return;
      video.volume = volumeRef.current;
      video.muted = isMutedRef.current;

      try {
        await video.play();
        if (token !== sessionTokenRef.current) return;
        setMutedByAutoplayPolicy(false);
      } catch (err) {
        if (token !== sessionTokenRef.current) return;
        const name = err instanceof Error ? err.name : "";
        if (name === "NotAllowedError" && !video.muted) {
          video.muted = true;
          isMutedRef.current = true;
          setIsMuted(true);
          setMutedByAutoplayPolicy(true);
          try {
            await video.play();
          } catch {
            if (token === sessionTokenRef.current) {
              setStage("paused");
              setIsPlaying(false);
            }
          }
        }
      }
    },
    []
  );

  const scheduleReResolve = useCallback(
    (
      token: number,
      fallbackMessage: string,
      reason: "token_expired" | "transient" = "transient"
    ) => {
      if (token !== sessionTokenRef.current) return;

      if (reason === "token_expired") {
        if (reResolveCountRef.current < MAX_TOKEN_RE_RESOLVE_ATTEMPTS) {
          reResolveCountRef.current += 1;
          setStage("reconnecting");
          setErrorMessage(null);
          clearTimers();
          reconnectTimerRef.current = window.setTimeout(() => {
            if (token === sessionTokenRef.current) {
              setReloadNonce((n) => n + 1);
            }
          }, TRANSIENT_BACKOFF_DELAYS_MS[0]);
          return;
        }
      } else if (transientRetryCountRef.current < TRANSIENT_BACKOFF_DELAYS_MS.length) {
        const delayMs =
          TRANSIENT_BACKOFF_DELAYS_MS[transientRetryCountRef.current] ?? 1800;
        transientRetryCountRef.current += 1;
        setStage("reconnecting");
        setErrorMessage(null);
        clearTimers();
        reconnectTimerRef.current = window.setTimeout(() => {
          if (token === sessionTokenRef.current) {
            setReloadNonce((n) => n + 1);
          }
        }, delayMs);
        return;
      }

      setStage("error");
      setIsPlaying(false);
      setErrorMessage(fallbackMessage);
    },
    [clearTimers]
  );

  const attachPlaybackSource = useCallback(
    async (token: number) => {
      const video = videoRef.current;
      const resolution = resolutionRef.current;
      const queue = sourceQueueRef.current;
      const item = queue[sourceCursorRef.current];

      if (!video || !resolution || !item || token !== sessionTokenRef.current) {
        return;
      }

      const checkedUrl = validateLiveTvMediaUrl(item.url);
      if (!checkedUrl.valid || !checkedUrl.url) {
        if (sourceCursorRef.current + 1 < queue.length) {
          sourceCursorRef.current += 1;
          await attachPlaybackSource(token);
          return;
        }
        setStage("unavailable");
        setUnavailableReason("unallowlisted_source");
        setErrorMessage("No valid playable stream URL was returned for this channel.");
        return;
      }

      // Preserve query params verbatim without re-encoding or dropping tokens.
      const streamUrl = checkedUrl.url.toString();
      mediaRecoveryTriedRef.current = false;
      setStage("loading");
      setErrorMessage(null);
      setQualities([{ id: "auto", label: "Auto" }]);
      setSelectedQualityId("auto");
      setAutoDetectedHeight(null);
      if (item.serverKey) {
        setSelectedServerKey(item.serverKey);
      }

      await destroyMediaEngine();
      if (token !== sessionTokenRef.current) return;

      const tryNextSourceOrReResolve = async (
        reasonMsg: string,
        retryKind: "token_expired" | "transient" = "transient"
      ) => {
        if (token !== sessionTokenRef.current) return;
        if (sourceCursorRef.current + 1 < queue.length) {
          sourceCursorRef.current += 1;
          const nextItem = queue[sourceCursorRef.current];
          if (nextItem?.serverKey) {
            preferredServerKeyRef.current = nextItem.serverKey;
          }
          await attachPlaybackSource(token);
          return;
        }
        scheduleReResolve(token, reasonMsg, retryKind);
      };

      // DASH + ClearKey engine (Shaka Player loaded only dynamically on browser)
      if (item.kind === "dash" || isDashManifestUrl(streamUrl)) {
        try {
          const shakaMod = await import("shaka-player/dist/shaka-player.compiled");
          if (token !== sessionTokenRef.current) return;

          const shaka = shakaMod.default;
          shaka.polyfill.installAll();

          if (!shaka.Player.isBrowserSupported()) {
            setStage("unsupported");
            setErrorMessage(
              "Your browser does not support adaptive DASH / ClearKey playback."
            );
            return;
          }

          const player = new shaka.Player();
          shakaRef.current = player;

          const updateShakaQualities = () => {
            if (token !== sessionTokenRef.current || !shakaRef.current) return;
            const variants = shakaRef.current.getVariantTracks();
            shakaVariantMapRef.current.clear();

            const raw: RawQualityTrack[] = [];
            for (const track of variants) {
              const id = `shaka-${track.id}`;
              shakaVariantMapRef.current.set(id, track);
              raw.push({
                id,
                height: track.height ?? undefined,
                bitrate: track.bandwidth ?? undefined,
              });
            }

            setQualities(deduplicateQualityOptions(raw));
            const active = variants.find((t) => t.active);
            if (active?.height) {
              setAutoDetectedHeight(active.height);
            }
          };

          const handleShakaErrorDetail = (detail: unknown) => {
            const d = detail as
              | { category?: number; code?: number; data?: unknown[] }
              | undefined;
            const code = typeof d?.code === "number" ? d.code : 0;
            const category = typeof d?.category === "number" ? d.category : 0;
            const httpStatus =
              Array.isArray(d?.data) && typeof d.data[1] === "number"
                ? d.data[1]
                : null;

            // Shaka Category 6 = DRM (ClearKey / EME). Show honest error cleanly without key leakage.
            if (category === 6) {
              setStage("error");
              setIsPlaying(false);
              setErrorMessage(
                `ClearKey / DRM playback could not start in this browser (Code ${code}).`
              );
              return;
            }

            if (httpStatus === 401 || httpStatus === 403 || code === 1001 || code === 1002) {
              void tryNextSourceOrReResolve(
                `Stream authorization expired or restricted${httpStatus ? ` (HTTP ${httpStatus})` : ` (Code ${code})`}.`,
                "token_expired"
              );
              return;
            }

            void tryNextSourceOrReResolve(
              `Live stream interrupted${code ? ` (Code ${code})` : ""}. Try Reload Stream.`,
              "transient"
            );
          };

          player.addEventListener("trackschanged", updateShakaQualities);
          player.addEventListener("adaptation", updateShakaQualities);
          player.addEventListener("error", (evt) => {
            const detail = (evt as unknown as { detail?: unknown })?.detail;
            handleShakaErrorDetail(detail);
          });

          await player.attach(video);
          if (token !== sessionTokenRef.current) {
            await player.destroy();
            return;
          }

          if (resolution.drm?.type === "clearkey") {
            player.configure({
              drm: {
                clearKeys: {
                  [resolution.drm.keyId]: resolution.drm.key,
                },
              },
              streaming: {
                bufferingGoal: 18,
                rebufferingGoal: 3,
                retryParameters: {
                  maxAttempts: 3,
                  baseDelay: 800,
                  backoffFactor: 2,
                  fuzzFactor: 0.4,
                  timeout: 20_000,
                },
              },
            });
          } else {
            player.configure({
              streaming: {
                bufferingGoal: 18,
                rebufferingGoal: 3,
              },
            });
          }

          await player.load(streamUrl);
          if (token !== sessionTokenRef.current) return;

          setStage("manifest_loaded");
          updateShakaQualities();
          await attemptVideoPlay(video, token);
        } catch (err) {
          const detail = err as { category?: number; code?: number; data?: unknown[] };
          const category = typeof detail?.category === "number" ? detail.category : 0;
          const code = typeof detail?.code === "number" ? detail.code : 0;
          if (category === 6) {
            setStage("error");
            setIsPlaying(false);
            setErrorMessage(
              `ClearKey / DRM playback could not initialize in this browser (Code ${code}).`
            );
            return;
          }
          const httpStatus =
            Array.isArray(detail?.data) && typeof detail.data[1] === "number"
              ? detail.data[1]
              : null;
          await tryNextSourceOrReResolve(
            `Stream failed to initialize${code ? ` (Code ${code})` : ""}. It may be offline or geo-restricted.`,
            httpStatus === 401 || httpStatus === 403 ? "token_expired" : "transient"
          );
        }
        return;
      }

      // HLS engine (hls.js for Chromium/Firefox, native HLS fallback for Safari)
      try {
        const hlsMod = await import("hls.js");
        if (token !== sessionTokenRef.current) return;

        const Hls = hlsMod.default;
        if (Hls.isSupported()) {
          const hls = new Hls({
            enableWorker: true,
            lowLatencyMode: false,
            backBufferLength: 30,
            maxBufferLength: 30,
            manifestLoadingTimeOut: 20_000,
            levelLoadingTimeOut: 20_000,
            fragLoadingTimeOut: 25_000,
          });
          hlsRef.current = hls;

          hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
            if (token !== sessionTokenRef.current) return;
            setStage("manifest_loaded");
            const raw: RawQualityTrack[] = data.levels.map((lvl, idx) => ({
              id: `hls-${idx}`,
              height: lvl.height || undefined,
              bitrate: lvl.bitrate || undefined,
            }));
            setQualities(deduplicateQualityOptions(raw));
            void attemptVideoPlay(video, token);
          });

          hls.on(Hls.Events.LEVEL_SWITCHED, (_evt, data) => {
            if (token !== sessionTokenRef.current) return;
            const level = hls.levels[data.level];
            if (level?.height) {
              setAutoDetectedHeight(level.height);
            }
          });

          hls.on(Hls.Events.ERROR, (_evt, data) => {
            if (token !== sessionTokenRef.current) return;
            if (!data.fatal) return;

            if (
              data.type === Hls.ErrorTypes.MEDIA_ERROR &&
              !mediaRecoveryTriedRef.current
            ) {
              mediaRecoveryTriedRef.current = true;
              setStage("reconnecting");
              hls.recoverMediaError();
              return;
            }

            const statusCode = data.response?.code;
            const isAuthExpired = statusCode === 401 || statusCode === 403;

            void tryNextSourceOrReResolve(
              `Live stream interrupted or timed out${statusCode ? ` (HTTP ${statusCode})` : ""}. Try Reload Stream.`,
              isAuthExpired ? "token_expired" : "transient"
            );
          });

          hls.attachMedia(video);
          hls.loadSource(streamUrl);
          return;
        }

        if (video.canPlayType("application/vnd.apple.mpegurl")) {
          video.src = streamUrl;
          video.load();
          await attemptVideoPlay(video, token);
          return;
        }

        setStage("unsupported");
        setErrorMessage(
          "Live HLS playback is not supported in this browser environment."
        );
      } catch {
        await tryNextSourceOrReResolve(
          "Unable to initialize HLS stream player for this channel."
        );
      }
    },
    [attemptVideoPlay, destroyMediaEngine, scheduleReResolve]
  );

  // Sync <video> element lifecycle events to UI stage and DVR range
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const onPlaying = () => {
      setIsPlaying(true);
      setStage("playing");
      setErrorMessage(null);
      updateSeekableMetrics();
      if (healthyTimerRef.current !== null) {
        window.clearTimeout(healthyTimerRef.current);
      }
      healthyTimerRef.current = window.setTimeout(() => {
        reResolveCountRef.current = 0;
        transientRetryCountRef.current = 0;
      }, 15_000);
    };

    const onWaiting = () => {
      setStage((prev) =>
        prev === "error" || prev === "unavailable" || prev === "unsupported"
          ? prev
          : "buffering"
      );
    };

    const onPause = () => {
      setIsPlaying(false);
      setStage((prev) => (prev === "playing" || prev === "buffering" ? "paused" : prev));
    };

    const onTimeUpdate = () => {
      updateSeekableMetrics();
    };

    const onVolumeChange = () => {
      setVolumeState(video.volume);
      setIsMuted(video.muted);
    };

    const onNativeError = () => {
      // Only handle native <video src=...> errors (Safari HLS); Hls.js and Shaka manage their own error events
      if (!hlsRef.current && !shakaRef.current && video.getAttribute("src")) {
        scheduleReResolve(
          sessionTokenRef.current,
          "Live stream could not be loaded by the browser."
        );
      }
    };

    video.addEventListener("playing", onPlaying);
    video.addEventListener("waiting", onWaiting);
    video.addEventListener("pause", onPause);
    video.addEventListener("timeupdate", onTimeUpdate);
    video.addEventListener("progress", onTimeUpdate);
    video.addEventListener("loadedmetadata", onTimeUpdate);
    video.addEventListener("volumechange", onVolumeChange);
    video.addEventListener("error", onNativeError);

    return () => {
      video.removeEventListener("playing", onPlaying);
      video.removeEventListener("waiting", onWaiting);
      video.removeEventListener("pause", onPause);
      video.removeEventListener("timeupdate", onTimeUpdate);
      video.removeEventListener("progress", onTimeUpdate);
      video.removeEventListener("loadedmetadata", onTimeUpdate);
      video.removeEventListener("volumechange", onVolumeChange);
      video.removeEventListener("error", onNativeError);
    };
  }, [scheduleReResolve, updateSeekableMetrics]);

  // Reset attempt counters & server choice on channel / version switch
  useEffect(() => {
    reResolveCountRef.current = 0;
    transientRetryCountRef.current = 0;
    preferredServerKeyRef.current = null;
    setSelectedServerKey(null);
    setServers([]);
    setZoomIndex(0);
  }, [channelId, version]);

  // Resolve fresh live stream on mount / channel switch / manual reload / bounded reconnect
  useEffect(() => {
    const token = ++sessionTokenRef.current;
    fetchAbortRef.current?.abort();
    const controller = new AbortController();
    fetchAbortRef.current = controller;

    setStage((prev) => (prev === "reconnecting" ? "reconnecting" : "resolving"));
    setErrorMessage(null);
    setUnavailableReason(undefined);
    setIsPlaying(false);
    setIsSeekableLive(false);
    setQualities([{ id: "auto", label: "Auto" }]);
    setSelectedQualityId("auto");

    const cachedMatch =
      version === "v1"
        ? getCachedBrowserV1Catalogue()?.channels.find((c) => c.id === channelId)
        : undefined;
    if (cachedMatch) {
      setResolvedMeta({
        id: cachedMatch.id,
        name: cachedMatch.name,
        category: cachedMatch.category,
        language: cachedMatch.language,
        logoUrl: cachedMatch.logoUrl,
        version: "v1",
      });
    }

    const resolveV1DirectBrowser = async (): Promise<LiveTvStreamResolution | null> => {
      if (version !== "v1" || !isValidLiveTvChannelId(channelId)) return null;
      try {
        let knownIds = getBrowserV1KnownChannelIds();
        if (!knownIds) {
          const cat = await fetchAndNormalizeDirectV1Catalogue(controller.signal);
          if (controller.signal.aborted || token !== sessionTokenRef.current) {
            return null;
          }
          knownIds = cat ? new Set(cat.channels.map((c) => c.id)) : null;
        }
        if (!knownIds || !knownIds.has(channelId)) {
          return null;
        }

        const directRes = await fetch(
          `${LIVE_TV_API_ORIGIN}/api/public/channels/${encodeURIComponent(channelId)}`,
          {
            method: "GET",
            headers: { Accept: "application/json" },
            signal: controller.signal,
          }
        );
        if (!directRes.ok) return null;
        const raw = await directRes.json().catch(() => null);
        return normalizeV1StreamResolution(channelId, raw, "browser_direct");
      } catch {
        return null;
      }
    };

    const run = async () => {
      try {
        const res = await fetch(
          `/api/live-tv/resolve/${encodeURIComponent(channelId)}?version=${encodeURIComponent(version)}`,
          {
            method: "GET",
            cache: "no-store",
            signal: controller.signal,
          }
        );

        let body = (await res.json().catch(() => null)) as
          | (LiveTvStreamResolution & { error?: string })
          | null;

        if (token !== sessionTokenRef.current) return;

        if (!res.ok || !body) {
          // If server edge (e.g. non-India PoP) cannot resolve a regional V1 channel ID,
          // verify against the browser's V1 catalogue and resolve directly via CORS if present.
          if (version === "v1" && (res.status === 404 || res.status >= 500)) {
            const direct = await resolveV1DirectBrowser();
            if (token !== sessionTokenRef.current || controller.signal.aborted) {
              return;
            }
            if (direct) {
              body = direct;
            }
          }
        }

        if (!body || !("streamKind" in body)) {
          if (res.status === 502 || res.status === 504 || res.status === 429) {
            scheduleReResolve(
              token,
              "Unable to resolve channel stream right now. Please try Reload Stream.",
              "transient"
            );
            return;
          }
          setStage(res.status === 404 ? "unavailable" : "error");
          setUnavailableReason(res.status === 404 ? "no_active_server" : undefined);
          setErrorMessage(
            (body as { error?: string } | null)?.error ||
              (res.status === 404
                ? "No active server is currently available for this channel."
                : "Unable to resolve channel stream right now.")
          );
          return;
        }

        resolutionRef.current = body;
        setResolvedMeta({
          id: body.id,
          name: body.name,
          category: body.category,
          language: body.language,
          logoUrl: body.logoUrl,
          version: body.version,
        });

        const safeServers: LiveTvServerChoice[] = body.servers.map((srv) => ({
          key: srv.key,
          label: srv.label,
        }));
        setServers(safeServers);

        if (body.streamKind === "unavailable") {
          setStage("unavailable");
          setUnavailableReason(body.unavailableReason ?? "no_public_stream");
          setErrorMessage(
            body.unavailableReason === "no_active_server"
              ? "No active server is currently available for this channel."
              : "This channel does not currently provide a playable public stream."
          );
          await destroyMediaEngine();
          return;
        }

        setStage("resolved");

        // Build prioritized playback queue in memory
        const queue: Array<{
          url: string;
          kind: "dash" | "hls";
          serverKey?: string;
        }> = [];

        if (body.servers.length > 0) {
          const preferred = preferredServerKeyRef.current;
          const ordered = preferred
            ? [
                ...body.servers.filter((s) => s.key === preferred),
                ...body.servers.filter((s) => s.key !== preferred),
              ]
            : body.servers;

          for (const srv of ordered) {
            queue.push({
              url: srv.playableUrl,
              kind: "hls",
              serverKey: srv.key,
            });
          }
        }

        for (const srcUrl of body.sources) {
          const kind: "dash" | "hls" =
            body.streamKind === "dash" || isDashManifestUrl(srcUrl)
              ? "dash"
              : isHlsManifestUrl(srcUrl)
                ? "hls"
                : body.streamKind;
          queue.push({ url: srcUrl, kind });
        }

        if (queue.length === 0) {
          setStage("unavailable");
          setUnavailableReason("no_public_stream");
          setErrorMessage("This channel has no playable stream sources right now.");
          await destroyMediaEngine();
          return;
        }

        sourceQueueRef.current = queue;
        sourceCursorRef.current = 0;
        setStage("connecting");
        await attachPlaybackSource(token);
      } catch (err) {
        if (controller.signal.aborted || token !== sessionTokenRef.current) return;
        const msg =
          err instanceof Error && err.message
            ? err.message
            : "Connection interrupted while loading this channel.";
        scheduleReResolve(token, msg, "transient");
      }
    };

    void run();

    return () => {
      controller.abort();
      void destroyMediaEngine();
    };
  }, [
    attachPlaybackSource,
    channelId,
    destroyMediaEngine,
    reloadNonce,
    scheduleReResolve,
    version,
  ]);

  // Track Fullscreen changes cleanly
  useEffect(() => {
    const onFullscreenChange = () => {
      const container = stageContainerRef.current;
      const doc = document as Document & {
        webkitFullscreenElement?: Element | null;
      };
      const activeEl = doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
      const fs = Boolean(container && activeEl && (activeEl === container || container.contains(activeEl)));
      setIsFullscreen(fs);

      if (!fs) {
        try {
          screen.orientation?.unlock?.();
        } catch {
          // Ignore unsupported orientation unlock
        }
      }
    };

    document.addEventListener("fullscreenchange", onFullscreenChange);
    document.addEventListener("webkitfullscreenchange", onFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      document.removeEventListener("webkitfullscreenchange", onFullscreenChange);
    };
  }, []);

  const togglePlay = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;

    if (video.paused || video.ended) {
      try {
        await video.play();
      } catch {
        // Ignore user-gesture interruption
      }
    } else {
      video.pause();
    }
  }, []);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !video.muted;
    video.muted = nextMuted;
    isMutedRef.current = nextMuted;
    setIsMuted(nextMuted);
    if (!nextMuted) {
      setMutedByAutoplayPolicy(false);
    }
  }, []);

  const setVolume = useCallback((nextVolume: number) => {
    const video = videoRef.current;
    const clamped = Math.min(1, Math.max(0, nextVolume));
    volumeRef.current = clamped;
    setVolumeState(clamped);

    if (video) {
      video.volume = clamped;
      if (clamped > 0 && video.muted) {
        video.muted = false;
        isMutedRef.current = false;
        setIsMuted(false);
        setMutedByAutoplayPolicy(false);
      } else if (clamped === 0) {
        video.muted = true;
        isMutedRef.current = true;
        setIsMuted(true);
      }
    }
  }, []);

  const selectQuality = useCallback((qualityId: string) => {
    setSelectedQualityId(qualityId);

    if (hlsRef.current) {
      if (qualityId === "auto") {
        hlsRef.current.currentLevel = -1;
      } else if (qualityId.startsWith("hls-")) {
        const idx = Number.parseInt(qualityId.slice(4), 10);
        if (Number.isFinite(idx) && idx >= 0 && idx < hlsRef.current.levels.length) {
          hlsRef.current.currentLevel = idx;
        }
      }
      return;
    }

    if (shakaRef.current) {
      if (qualityId === "auto") {
        shakaRef.current.configure({ abr: { enabled: true } });
      } else {
        const track = shakaVariantMapRef.current.get(qualityId);
        if (track) {
          shakaRef.current.configure({ abr: { enabled: false } });
          shakaRef.current.selectVariantTrack(track, true);
        }
      }
    }
  }, []);

  const selectServer = useCallback(
    (serverKey: string) => {
      preferredServerKeyRef.current = serverKey;
      setSelectedServerKey(serverKey);
      const idx = sourceQueueRef.current.findIndex(
        (entry) => entry.serverKey === serverKey
      );
      if (idx >= 0) {
        sourceCursorRef.current = idx;
        void attachPlaybackSource(sessionTokenRef.current);
      } else {
        setReloadNonce((n) => n + 1);
      }
    },
    [attachPlaybackSource]
  );

  const seekTo = useCallback(
    (seconds: number) => {
      const video = videoRef.current;
      if (!video || !isSeekableLive) return;
      const clamped = Math.min(seekEnd, Math.max(seekStart, seconds));
      video.currentTime = clamped;
      setCurrentTime(clamped);
    },
    [isSeekableLive, seekEnd, seekStart]
  );

  const reloadStream = useCallback(() => {
    reResolveCountRef.current = 0;
    transientRetryCountRef.current = 0;
    setReloadNonce((n) => n + 1);
  }, []);

  const goLive = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;

    if (isSeekableLive && seekEnd > seekStart) {
      video.currentTime = Math.max(seekStart, seekEnd - 0.5);
      setCurrentTime(video.currentTime);
      if (video.paused) {
        try {
          await video.play();
        } catch {
          // Ignore interruption
        }
      }
      return;
    }

    // Non-DVR live streams: if paused or errored, refresh to the live edge.
    if (video.paused || stage === "error" || stage === "paused") {
      reloadStream();
    }
  }, [isSeekableLive, reloadStream, seekEnd, seekStart, stage]);

  const zoomIn = useCallback(() => {
    setZoomIndex((i) => Math.min(ZOOM_STEPS.length - 1, i + 1));
  }, []);

  const zoomOut = useCallback(() => {
    setZoomIndex((i) => Math.max(0, i - 1));
  }, []);

  const resetZoom = useCallback(() => {
    setZoomIndex(0);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const container = stageContainerRef.current as
      | (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> | void })
      | null;
    const video = videoRef.current as
      | (HTMLVideoElement & { webkitEnterFullscreen?: () => void })
      | null;
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };

    try {
      if (doc.fullscreenElement || doc.webkitFullscreenElement) {
        if (doc.exitFullscreen) {
          await doc.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        }
        return;
      }

      if (container?.requestFullscreen) {
        await container.requestFullscreen();
      } else if (container?.webkitRequestFullscreen) {
        await container.webkitRequestFullscreen();
      } else if (video?.webkitEnterFullscreen) {
        video.webkitEnterFullscreen();
      }

      // Softly lock landscape on mobile coarse pointers when entering fullscreen
      if (window.matchMedia?.("(pointer: coarse)").matches) {
        const orientation = screen.orientation as ScreenOrientation & {
          lock?: (orientation: string) => Promise<void>;
        };
        await orientation?.lock?.("landscape").catch(() => {});
      }
    } catch {
      // Gracefully ignore fullscreen rejection in headless/sandbox environments
    }
  }, []);

  const selectedOption = qualities.find((q) => q.id === selectedQualityId);
  const activeQualityLabel =
    selectedQualityId === "auto"
      ? autoDetectedHeight
        ? `Auto (${autoDetectedHeight}p)`
        : "Auto"
      : selectedOption?.label ?? "Auto";

  const behindLiveSeconds = isSeekableLive
    ? Math.max(0, Math.round(seekEnd - currentTime))
    : 0;
  const isAtLiveEdge = isSeekableLive
    ? behindLiveSeconds <= 15 && stage !== "paused"
    : stage === "playing";

  const zoom = ZOOM_STEPS[zoomIndex] ?? 1;

  return {
    videoRef,
    stageContainerRef,
    stage,
    statusText: getStageStatusText(stage),
    errorMessage,
    unavailableReason,
    resolvedMeta,
    qualities,
    selectedQualityId,
    activeQualityLabel,
    servers,
    selectedServerKey,
    isPlaying,
    isMuted,
    mutedByAutoplayPolicy,
    volume,
    isFullscreen,
    zoom,
    canZoomIn: zoomIndex < ZOOM_STEPS.length - 1,
    canZoomOut: zoomIndex > 0,
    isSeekableLive,
    seekStart,
    seekEnd,
    currentTime,
    behindLiveSeconds,
    isAtLiveEdge,
    togglePlay,
    toggleMute,
    setVolume,
    selectQuality,
    selectServer,
    seekTo,
    goLive,
    reloadStream,
    zoomIn,
    zoomOut,
    resetZoom,
    toggleFullscreen,
  };
}
