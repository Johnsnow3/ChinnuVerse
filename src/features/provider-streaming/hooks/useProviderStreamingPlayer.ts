"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type HlsType from "hls.js";
import { parseVttCues, getActiveCueText, type VttCue } from "@/lib/subtitles/vtt-cue-parser";
import type {
  NormalizedStreamingServer,
  NormalizedStreamingSubtitle,
  StreamingProviderId,
} from "../types";
import {
  getStreamingTitleProgress,
  readStreamingPreferences,
  saveStreamingProgress,
  updateStreamingPreferences,
} from "../utils/storage";
import {
  isMobileTouchViewport,
  isPortraitViewport,
  requestOttLandscapeOrientation,
  restoreOttOrientationSafely,
  type OrientationAttemptStatus,
} from "../utils/orientation";

export type PlayerDialogKind =
  | null
  | "audio"
  | "subtitle"
  | "speed"
  | "quality";

export interface ManifestVariantOption {
  index: number; // -1 for Auto, 0..N for specific HLS level
  height: number;
  width: number;
  bitrate: number;
  label: string;
}

export interface PlayerAudioOption {
  id: number;
  name: string;
  lang: string;
  details: string;
}

export interface UseProviderPlayerParams {
  providerId: StreamingProviderId;
  streamLink: string;
  titleLink: string;
  mediaType: string;
  title: string;
  episodeLabel?: string;
  seasonIndex?: number;
  episodeIndex?: number;
  image?: string;
  preferredServerName?: string;
}

function chooseDefaultServerIndex(
  servers: NormalizedStreamingServer[],
  providerId: StreamingProviderId,
  preferredServerName?: string
): number {
  if (servers.length === 0) return -1;

  if (preferredServerName) {
    const exact = servers.findIndex(
      (s) => s.serverName.toLowerCase() === preferredServerName.toLowerCase()
    );
    if (exact >= 0) return exact;
  }

  const prefs = readStreamingPreferences();
  const savedSrv = prefs.preferredServerByProvider[providerId];
  if (savedSrv) {
    const match = servers.findIndex((s) => s.serverName === savedSrv);
    if (match >= 0) return match;
  }

  // Pick lowest available valid quality source (e.g. 480p before 720p/1080p)
  let bestIdx = 0;
  let lowestHeight = Number.POSITIVE_INFINITY;
  for (let i = 0; i < servers.length; i++) {
    const h = servers[i]!.reportedHeight;
    if (typeof h === "number" && h > 0 && h < lowestHeight) {
      lowestHeight = h;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export function useProviderStreamingPlayer(params: UseProviderPlayerParams) {
  const {
    providerId,
    streamLink,
    titleLink,
    mediaType,
    title,
    episodeLabel,
    seasonIndex,
    episodeIndex,
    image,
    preferredServerName,
  } = params;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<HlsType | null>(null);
  const pendingSeekRef = useRef<number | null>(null);
  const initialProgressAppliedRef = useRef(false);
  const hasPlayedOnceRef = useRef(false);
  const autoHideTimerRef = useRef<number | null>(null);
  const orientationLockedRef = useRef(false);
  const orientationAttemptedForPlayRef = useRef(false);
  const autoFullscreenTriedRef = useRef(false);

  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const [isPortrait, setIsPortrait] = useState(false);
  const [orientationStatus, setOrientationStatus] =
    useState<OrientationAttemptStatus>("idle");
  const [viewportSize, setViewportSize] = useState<{
    width: number;
    height: number;
  }>({ width: 0, height: 0 });

  const [resolving, setResolving] = useState(true);
  const [resolveError, setResolveError] = useState<string | null>(null);
  const [servers, setServers] = useState<NormalizedStreamingServer[]>([]);
  const [selectedServerIdx, setSelectedServerIdx] = useState<number>(-1);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [engineKind, setEngineKind] = useState<"hls.js" | "native" | "none">("none");
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [buffering, setBuffering] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);

  const [variantLevels, setVariantLevels] = useState<ManifestVariantOption[]>([]);
  const [selectedLevelIndex, setSelectedLevelIndex] = useState<number>(-1);
  const [currentPlayingHeight, setCurrentPlayingHeight] = useState<number | null>(null);

  const [audioTracks, setAudioTracks] = useState<PlayerAudioOption[]>([]);
  const [selectedAudioId, setSelectedAudioId] = useState<number>(-1);

  const [selectedSubtitleId, setSelectedSubtitleId] = useState<string | null>(null);
  const [subtitleCues, setSubtitleCues] = useState<VttCue[]>([]);
  const [subtitleDelaySec, setSubtitleDelaySec] = useState(0);
  const [subtitleError, setSubtitleError] = useState<string | null>(null);

  const [playbackRate, setPlaybackRate] = useState(1);
  const [fitMode, setFitMode] = useState<"contain" | "cover">("contain");
  const [nightDim, setNightDim] = useState(false);
  const [locked, setLocked] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [activeDialog, setActiveDialog] = useState<PlayerDialogKind>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPipSupported, setIsPipSupported] = useState(false);
  const [isPipActive, setIsPipActive] = useState(false);

  // Hydrate client preferences once on mount
  useEffect(() => {
    const prefs = readStreamingPreferences();
    setPlaybackRate(prefs.playbackRate || 1);
    setFitMode(prefs.fitMode === "cover" ? "cover" : "contain");
    setIsPipSupported(
      typeof document !== "undefined" && Boolean(document.pictureInPictureEnabled)
    );
  }, []);

  const attemptLandscapeLock = useCallback(async () => {
    if (!isMobileTouchViewport()) {
      setOrientationStatus("idle");
      return "idle" as OrientationAttemptStatus;
    }
    const status = await requestOttLandscapeOrientation();
    orientationLockedRef.current = status === "locked";
    setOrientationStatus(status);
    return status;
  }, []);

  const restoreOrientation = useCallback(() => {
    if (orientationLockedRef.current || isMobileTouchViewport()) {
      restoreOttOrientationSafely();
    }
    orientationLockedRef.current = false;
    setOrientationStatus("idle");
  }, []);

  // Landscape-first lifecycle on mobile + orientation/resize tracking + clean exit restoration
  useEffect(() => {
    const syncViewport = () => {
      const mobile = isMobileTouchViewport();
      const portrait = isPortraitViewport();
      setIsMobileViewport(mobile);
      setIsPortrait(portrait);
      if (typeof window !== "undefined") {
        setViewportSize({
          width: window.innerWidth,
          height: window.innerHeight,
        });
      }
      // Trigger clean video layout/buffer check after viewport rotation
      if (hlsRef.current && videoRef.current) {
        try {
          hlsRef.current.nextLoadLevel = hlsRef.current.nextLoadLevel;
        } catch {
          // Ignore non-critical HLS hint
        }
      }
    };

    syncViewport();
    if (isMobileTouchViewport()) {
      void attemptLandscapeLock();
    }

    window.addEventListener("resize", syncViewport);
    window.addEventListener("orientationchange", syncViewport);
    const screenOri =
      typeof screen !== "undefined" ? screen.orientation : undefined;
    screenOri?.addEventListener?.("change", syncViewport);

    const onLeave = () => restoreOrientation();
    window.addEventListener("pagehide", onLeave);
    window.addEventListener("beforeunload", onLeave);

    return () => {
      window.removeEventListener("resize", syncViewport);
      window.removeEventListener("orientationchange", syncViewport);
      screenOri?.removeEventListener?.("change", syncViewport);
      window.removeEventListener("pagehide", onLeave);
      window.removeEventListener("beforeunload", onLeave);
      restoreOrientation();
    };
  }, [attemptLandscapeLock, restoreOrientation]);

  // Restore orientation immediately if playback encounters a fatal unplayable error
  useEffect(() => {
    if ((resolveError || playbackError) && orientationLockedRef.current) {
      restoreOrientation();
    }
  }, [resolveError, playbackError, restoreOrientation]);

  const selectedServer = useMemo(
    () => (selectedServerIdx >= 0 ? servers[selectedServerIdx] ?? null : null),
    [servers, selectedServerIdx]
  );

  const persistCurrentProgress = useCallback(() => {
    const v = videoRef.current;
    if (!v || !hasPlayedOnceRef.current) return;
    if (!Number.isFinite(v.duration) || v.duration <= 1 || v.currentTime <= 0) {
      return;
    }
    saveStreamingProgress({
      providerId,
      titleLink: titleLink || streamLink,
      episodeLink: streamLink,
      title,
      episodeLabel,
      seasonIndex,
      episodeIndex,
      image,
      mediaType,
      positionSeconds: v.currentTime,
      durationSeconds: v.duration,
    });
  }, [
    providerId,
    titleLink,
    streamLink,
    title,
    episodeLabel,
    seasonIndex,
    episodeIndex,
    image,
    mediaType,
  ]);

  // Step 1: Resolve fresh streams from ChinnuVerse backend close to playback time
  useEffect(() => {
    const controller = new AbortController();
    initialProgressAppliedRef.current = false;
    hasPlayedOnceRef.current = false;
    pendingSeekRef.current = null;

    setResolving(true);
    setResolveError(null);
    setPlaybackError(null);
    setServers([]);
    setSelectedServerIdx(-1);

    (async () => {
      try {
        const res = await fetch(
          `/api/providers/streaming/${encodeURIComponent(providerId)}/stream?link=${encodeURIComponent(streamLink)}&type=${encodeURIComponent(mediaType)}&download=false`,
          { signal: controller.signal, cache: "no-store" }
        );
        const json = (await res.json()) as {
          success?: boolean;
          servers?: NormalizedStreamingServer[];
          error?: { message?: string };
        };
        if (!res.ok || !json.success || !json.servers) {
          throw new Error(
            json.error?.message || "Failed to resolve stream sources."
          );
        }
        if (json.servers.length === 0) {
          throw new Error("No playable streams returned by provider.");
        }

        setServers(json.servers);
        const defaultIdx = chooseDefaultServerIndex(
          json.servers,
          providerId,
          preferredServerName
        );
        setSelectedServerIdx(defaultIdx);

        // Auto-select preferred subtitle if language matches cleanly
        const prefs = readStreamingPreferences();
        const chosen = json.servers[defaultIdx];
        if (chosen && prefs.preferredSubtitleLang) {
          const matchingSub = chosen.subtitles.find(
            (s) =>
              s.language.toLowerCase() ===
              prefs.preferredSubtitleLang!.toLowerCase()
          );
          if (matchingSub) setSelectedSubtitleId(matchingSub.id);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setResolveError(
          err instanceof Error
            ? err.message
            : "Unable to load stream sources."
        );
      } finally {
        setResolving(false);
      }
    })();

    return () => {
      controller.abort();
    };
  }, [providerId, streamLink, mediaType, preferredServerName, reloadNonce]);

  // Step 2: Initialize single exclusive HLS engine (hls.js OR Safari native HLS)
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !selectedServer) return;

    let cancelled = false;
    setPlaybackError(null);
    setBuffering(true);
    setVariantLevels([]);
    setSelectedLevelIndex(-1);
    setCurrentPlayingHeight(selectedServer.reportedHeight);
    setAudioTracks([]);
    setSelectedAudioId(-1);

    // Check saved resume timestamp on very first attachment of this title/episode
    if (!initialProgressAppliedRef.current && pendingSeekRef.current === null) {
      const saved = getStreamingTitleProgress(providerId, streamLink);
      if (saved && saved.positionSeconds > 5 && saved.positionSeconds < saved.durationSeconds - 10) {
        pendingSeekRef.current = saved.positionSeconds;
      }
      initialProgressAppliedRef.current = true;
    }

    const cleanupEngine = () => {
      if (hlsRef.current) {
        try {
          hlsRef.current.destroy();
        } catch {
          // ignore
        }
        hlsRef.current = null;
      }
      video.pause();
      video.removeAttribute("src");
      video.load();
    };

    cleanupEngine();

    let netRetries = 0;
    let mediaRecovered = false;
    let lastTimeCommitMs = 0;
    let lastCommittedSec = -1;
    let lastCommittedDuration = -1;
    let lastCommittedBuf = -1;

    const applyPendingSeekAndRate = () => {
      video.playbackRate = playbackRate;
      video.defaultPlaybackRate = playbackRate;
      if (pendingSeekRef.current !== null && Number.isFinite(pendingSeekRef.current)) {
        const targetTime = pendingSeekRef.current;
        pendingSeekRef.current = null;
        try {
          video.currentTime = targetTime;
        } catch {
          // wait for seekable range
        }
      }
    };

    const syncHlsAudioTracks = (hls: HlsType) => {
      const mapped: PlayerAudioOption[] = (hls.audioTracks || []).map((t, idx) => ({
        id: typeof t.id === "number" ? t.id : idx,
        name: t.name || t.lang || `Audio Track ${idx + 1}`,
        lang: t.lang || "",
        details: t.audioCodec
          ? `${t.audioCodec} · ${t.name || t.lang || idx + 1}`
          : t.lang
            ? `${t.lang.toUpperCase()} · Track ${idx + 1}`
            : `Track ${idx + 1}`,
      }));
      setAudioTracks(mapped);
      setSelectedAudioId(hls.audioTrack ?? -1);
    };

    const onLoadedMetadata = () => {
      if (Number.isFinite(video.duration)) setDuration(video.duration);
      applyPendingSeekAndRate();
    };

    const onCanPlay = () => {
      setBuffering(false);
      applyPendingSeekAndRate();
      void Promise.resolve(video.play()).catch(() => {
        // Browser autoplay blocked cleanly -> user can tap Play
      });
    };

    const onTimeUpdate = () => {
      if (video.readyState >= 2 && video.currentTime > 0.5) {
        hasPlayedOnceRef.current = true;
      }
      const now = performance.now();
      const ct = video.currentTime;
      // Throttle React state updates cleanly (~220ms) unless playback just jumped significantly
      if (
        now - lastTimeCommitMs < 220 &&
        Math.abs(ct - lastCommittedSec) < 0.75
      ) {
        return;
      }
      lastTimeCommitMs = now;
      lastCommittedSec = ct;
      setCurrentTime(ct);

      if (Number.isFinite(video.duration)) {
        if (Math.abs(video.duration - lastCommittedDuration) >= 0.5) {
          lastCommittedDuration = video.duration;
          setDuration(video.duration);
        }
      }
      if (video.buffered.length > 0) {
        const nextBuf = video.buffered.end(video.buffered.length - 1);
        if (Math.abs(nextBuf - lastCommittedBuf) >= 0.5) {
          lastCommittedBuf = nextBuf;
          setBufferedEnd(nextBuf);
        }
      }
    };

    const onPlay = () => {
      setIsPlaying(true);
      setBuffering(false);
      hasPlayedOnceRef.current = true;
      if (isMobileTouchViewport() && !orientationAttemptedForPlayRef.current) {
        orientationAttemptedForPlayRef.current = true;
        void attemptLandscapeLock();
      }
    };
    const onPause = () => {
      setIsPlaying(false);
      persistCurrentProgress();
    };
    const onWaiting = () => setBuffering(true);
    const onPlaying = () => {
      setBuffering(false);
      setIsPlaying(true);
      hasPlayedOnceRef.current = true;
    };
    const onEnterPip = () => setIsPipActive(true);
    const onLeavePip = () => setIsPipActive(false);

    video.addEventListener("loadedmetadata", onLoadedMetadata);
    video.addEventListener("canplay", onCanPlay);
    video.addEventListener("timeupdate", onTimeUpdate);
    video.addEventListener("play", onPlay);
    video.addEventListener("pause", onPause);
    video.addEventListener("waiting", onWaiting);
    video.addEventListener("playing", onPlaying);
    video.addEventListener("enterpictureinpicture", onEnterPip);
    video.addEventListener("leavepictureinpicture", onLeavePip);

    (async () => {
      try {
        const hlsMod = await import("hls.js");
        if (cancelled) return;
        const Hls = hlsMod.default;

        if (Hls.isSupported()) {
          setEngineKind("hls.js");
          const hls = new Hls({
            enableWorker: true,
            startLevel: -1,
            maxBufferLength: 30,
            manifestLoadingTimeOut: 15_000,
            levelLoadingTimeOut: 15_000,
            fragLoadingTimeOut: 25_000,
            manifestLoadingMaxRetry: 2,
            levelLoadingMaxRetry: 2,
            fragLoadingMaxRetry: 2,
          });
          hlsRef.current = hls;

          hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
            if (cancelled) return;
            const levels: ManifestVariantOption[] = (data.levels || []).map(
              (lvl, index) => ({
                index,
                height: lvl.height || 0,
                width: lvl.width || 0,
                bitrate: lvl.bitrate || 0,
                label: lvl.height ? `${lvl.height}p` : `Level ${index + 1}`,
              })
            );
            setVariantLevels(levels);
            setSelectedLevelIndex(hls.currentLevel);
            syncHlsAudioTracks(hls);

            // Apply preferred audio language if returned in manifest
            const savedAudioLang = readStreamingPreferences().preferredAudioLang;
            if (savedAudioLang && hls.audioTracks?.length) {
              const found = hls.audioTracks.find(
                (t) =>
                  (t.lang || "").toLowerCase() === savedAudioLang.toLowerCase() ||
                  (t.name || "").toLowerCase().includes(savedAudioLang.toLowerCase())
              );
              if (found) {
                hls.audioTrack = found.id;
              }
            }
          });

          hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, () => {
            if (!cancelled) syncHlsAudioTracks(hls);
          });

          hls.on(Hls.Events.AUDIO_TRACK_SWITCHED, (_evt, data) => {
            if (!cancelled) setSelectedAudioId(data.id);
          });

          hls.on(Hls.Events.LEVEL_SWITCHED, (_evt, data) => {
            if (cancelled) return;
            const lvl = hls.levels?.[data.level];
            if (lvl?.height) {
              setCurrentPlayingHeight(lvl.height);
            }
          });

          hls.on(Hls.Events.ERROR, (_evt, data) => {
            if (cancelled || !data.fatal) return;
            if (data.type === Hls.ErrorTypes.NETWORK_ERROR && netRetries < 2) {
              netRetries++;
              hls.startLoad();
              return;
            }
            if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !mediaRecovered) {
              mediaRecovered = true;
              hls.recoverMediaError();
              return;
            }
            setBuffering(false);
            setPlaybackError(
              `Stream playback failed on ${selectedServer.serverName}. Try retrying or switching servers.`
            );
            try {
              hls.destroy();
            } catch {
              // ignore
            }
            hlsRef.current = null;
          });

          hls.attachMedia(video);
          hls.loadSource(selectedServer.playbackUrl);
          return;
        }

        // Native Safari / Apple HLS fallback ONLY when hls.js MSE isn't available
        if (video.canPlayType("application/vnd.apple.mpegurl")) {
          setEngineKind("native");
          video.src = selectedServer.playbackUrl;
          return;
        }

        setEngineKind("none");
        setBuffering(false);
        setPlaybackError("HLS playback is unsupported in this browser.");
      } catch {
        if (!cancelled) {
          setBuffering(false);
          setPlaybackError("Failed to initialize HLS playback engine.");
        }
      }
    })();

    return () => {
      cancelled = true;
      persistCurrentProgress();
      video.removeEventListener("loadedmetadata", onLoadedMetadata);
      video.removeEventListener("canplay", onCanPlay);
      video.removeEventListener("timeupdate", onTimeUpdate);
      video.removeEventListener("play", onPlay);
      video.removeEventListener("pause", onPause);
      video.removeEventListener("waiting", onWaiting);
      video.removeEventListener("playing", onPlaying);
      video.removeEventListener("enterpictureinpicture", onEnterPip);
      video.removeEventListener("leavepictureinpicture", onLeavePip);
      cleanupEngine();
    };
    // Intentionally excludes playbackRate & persistCurrentProgress to avoid tearing down HLS on speed change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedServer]);

  // Step 3: Fetch & parse selected WebVTT subtitle track cleanly
  const activeSubtitleMeta: NormalizedStreamingSubtitle | null = useMemo(() => {
    if (!selectedServer || !selectedSubtitleId) return null;
    return (
      selectedServer.subtitles.find((s) => s.id === selectedSubtitleId) ?? null
    );
  }, [selectedServer, selectedSubtitleId]);

  useEffect(() => {
    if (!activeSubtitleMeta) {
      setSubtitleCues([]);
      setSubtitleError(null);
      return;
    }

    const controller = new AbortController();
    setSubtitleError(null);

    (async () => {
      try {
        const res = await fetch(activeSubtitleMeta.vttBaseUrl, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const vttText = await res.text();
        const cues = parseVttCues(vttText);
        setSubtitleCues(cues);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setSubtitleCues([]);
        setSubtitleError("Unable to load selected subtitle track.");
      }
    })();

    return () => controller.abort();
  }, [activeSubtitleMeta]);

  const activeCueText = useMemo(() => {
    if (!selectedSubtitleId || subtitleCues.length === 0) return "";
    // Adding delay shifts cues later (+delay -> evaluate cue table at currentTime - delay)
    return getActiveCueText(subtitleCues, Math.max(0, currentTime - subtitleDelaySec));
  }, [selectedSubtitleId, subtitleCues, currentTime, subtitleDelaySec]);

  // Periodic & page-exit progress persistence
  useEffect(() => {
    const interval = window.setInterval(() => {
      persistCurrentProgress();
    }, 5000);
    const onUnload = () => persistCurrentProgress();
    window.addEventListener("pagehide", onUnload);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("pagehide", onUnload);
      window.removeEventListener("beforeunload", onUnload);
    };
  }, [persistCurrentProgress]);

  // Fullscreen state sync + unlock orientation cleanly when exiting fullscreen
  useEffect(() => {
    const onFs = () => {
      const fsActive = Boolean(document.fullscreenElement);
      setIsFullscreen(fsActive);
      if (!fsActive && orientationLockedRef.current) {
        restoreOrientation();
      }
    };
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, [restoreOrientation]);

  // Lock page scrolling strictly while OTT player is active in fullscreen; restore immediately on exit
  useEffect(() => {
    if (typeof document === "undefined") return;
    if (!isFullscreen) {
      document.body.style.overflow = "";
      return;
    }
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [isFullscreen]);

  // Controls inactivity timer
  const resetControlsTimer = useCallback(() => {
    if (autoHideTimerRef.current) {
      window.clearTimeout(autoHideTimerRef.current);
      autoHideTimerRef.current = null;
    }
    if (isPlaying && !activeDialog && !locked) {
      autoHideTimerRef.current = window.setTimeout(() => {
        setControlsVisible(false);
      }, 3800);
    }
  }, [isPlaying, activeDialog, locked]);

  useEffect(() => {
    resetControlsTimer();
    return () => {
      if (autoHideTimerRef.current) window.clearTimeout(autoHideTimerRef.current);
    };
  }, [resetControlsTimer, controlsVisible]);

  const enterLandscapeFullscreen = useCallback(async () => {
    const el = containerRef.current as
      | (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> | void })
      | null;
    const video = videoRef.current as
      | (HTMLVideoElement & { webkitEnterFullscreen?: () => void })
      | null;

    try {
      if (el && typeof el.requestFullscreen === "function") {
        await el.requestFullscreen();
      } else if (el && typeof el.webkitRequestFullscreen === "function") {
        await el.webkitRequestFullscreen();
      } else if (video && typeof video.webkitEnterFullscreen === "function") {
        video.webkitEnterFullscreen();
      }
    } catch {
      // Browser may deny programmatic fullscreen without native entitlement
    }
    await attemptLandscapeLock();
  }, [attemptLandscapeLock]);

  // Actions
  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      if (
        !autoFullscreenTriedRef.current &&
        isMobileTouchViewport() &&
        isPortraitViewport() &&
        !document.fullscreenElement
      ) {
        autoFullscreenTriedRef.current = true;
        void enterLandscapeFullscreen();
      }
      void Promise.resolve(v.play()).catch(() => {});
    } else {
      v.pause();
    }
    setControlsVisible(true);
    resetControlsTimer();
  }, [enterLandscapeFullscreen, resetControlsTimer]);

  const seekBy = useCallback(
    (deltaSec: number) => {
      const v = videoRef.current;
      if (!v) return;
      const max = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : Number.MAX_SAFE_INTEGER;
      const next = Math.min(max, Math.max(0, v.currentTime + deltaSec));
      v.currentTime = next;
      setCurrentTime(next);
      setControlsVisible(true);
      resetControlsTimer();
    },
    [resetControlsTimer]
  );

  const seekTo = useCallback(
    (seconds: number) => {
      const v = videoRef.current;
      if (!v) return;
      const clamped = Math.max(0, seconds);
      v.currentTime = clamped;
      setCurrentTime(clamped);
      setControlsVisible(true);
      resetControlsTimer();
    },
    [resetControlsTimer]
  );

  const selectServer = useCallback(
    (idx: number) => {
      if (idx < 0 || idx >= servers.length || idx === selectedServerIdx) return;
      const v = videoRef.current;
      if (v && Number.isFinite(v.currentTime) && v.currentTime > 0) {
        pendingSeekRef.current = v.currentTime;
      }
      const srv = servers[idx]!;
      updateStreamingPreferences({
        preferredServerByProvider: { [providerId]: srv.serverName },
      });
      setSelectedServerIdx(idx);
      setPlaybackError(null);
    },
    [servers, selectedServerIdx, providerId]
  );

  const selectQualityLevel = useCallback((levelIndex: number) => {
    setSelectedLevelIndex(levelIndex);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = levelIndex;
    }
  }, []);

  const selectAudioTrack = useCallback((trackId: number) => {
    setSelectedAudioId(trackId);
    if (hlsRef.current) {
      hlsRef.current.audioTrack = trackId;
      const chosen = hlsRef.current.audioTracks?.find((t) => t.id === trackId);
      if (chosen?.lang || chosen?.name) {
        updateStreamingPreferences({
          preferredAudioLang: chosen.lang || chosen.name || null,
        });
      }
    }
  }, []);

  const selectSubtitleTrack = useCallback(
    (subId: string | null) => {
      setSelectedSubtitleId(subId);
      const track = selectedServer?.subtitles.find((s) => s.id === subId);
      updateStreamingPreferences({
        preferredSubtitleLang: track?.language ?? null,
      });
    },
    [selectedServer]
  );

  const setSpeed = useCallback((rate: number) => {
    const clamped = Math.min(2, Math.max(0.25, Number(rate.toFixed(2))));
    setPlaybackRate(clamped);
    const v = videoRef.current;
    if (v) {
      try {
        v.playbackRate = clamped;
        v.defaultPlaybackRate = clamped;
      } catch {
        // keep UI synced to actual video rate if rejected
        setPlaybackRate(v.playbackRate);
        return;
      }
    }
    updateStreamingPreferences({ playbackRate: clamped });
  }, []);

  const cycleFitMode = useCallback(() => {
    const next = fitMode === "contain" ? "cover" : "contain";
    setFitMode(next);
    updateStreamingPreferences({ fitMode: next });
  }, [fitMode]);

  const toggleFullscreen = useCallback(async () => {
    const el = containerRef.current as
      | (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> | void })
      | null;
    const video = videoRef.current as
      | (HTMLVideoElement & { webkitEnterFullscreen?: () => void })
      | null;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        if (orientationLockedRef.current) {
          restoreOrientation();
        }
      } else if (typeof el.requestFullscreen === "function") {
        await el.requestFullscreen();
        if (isMobileTouchViewport()) {
          await attemptLandscapeLock();
        }
      } else if (typeof el.webkitRequestFullscreen === "function") {
        await el.webkitRequestFullscreen();
        if (isMobileTouchViewport()) {
          await attemptLandscapeLock();
        }
      } else if (video && typeof video.webkitEnterFullscreen === "function") {
        video.webkitEnterFullscreen();
      }
    } catch {
      // gracefully ignore browser fullscreen denials
    }
  }, [attemptLandscapeLock, restoreOrientation]);

  const togglePictureInPicture = useCallback(async () => {
    const v = videoRef.current;
    if (!v || !isPipSupported) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await v.requestPictureInPicture();
      }
    } catch {
      // ignore PiP errors cleanly
    }
  }, [isPipSupported]);

  const retryPlayback = useCallback(() => {
    const v = videoRef.current;
    if (v && Number.isFinite(v.currentTime) && v.currentTime > 0) {
      pendingSeekRef.current = v.currentTime;
    }
    setReloadNonce((n) => n + 1);
  }, []);

  const activeAudioLabel = useMemo(() => {
    const active = audioTracks.find((t) => t.id === selectedAudioId);
    return active?.name || audioTracks[0]?.name || "Default";
  }, [audioTracks, selectedAudioId]);

  const activeSubtitleLabel = useMemo(() => {
    return activeSubtitleMeta?.label || "Off";
  }, [activeSubtitleMeta]);

  const activeQualityLabel = useMemo(() => {
    if (selectedLevelIndex >= 0) {
      const lvl = variantLevels.find((v) => v.index === selectedLevelIndex);
      if (lvl?.label) return lvl.label;
    }
    if (currentPlayingHeight) return `${currentPlayingHeight}p`;
    if (selectedServer?.reportedQuality) return `${selectedServer.reportedQuality}p`;
    return "Source";
  }, [selectedLevelIndex, variantLevels, currentPlayingHeight, selectedServer]);

  return {
    containerRef,
    videoRef,
    resolving,
    resolveError,
    servers,
    selectedServer,
    selectedServerIdx,
    engineKind,
    playbackError,
    buffering,
    isPlaying,
    currentTime,
    duration,
    bufferedEnd,
    variantLevels,
    selectedLevelIndex,
    currentPlayingHeight,
    audioTracks,
    selectedAudioId,
    activeAudioLabel,
    activeQualityLabel,
    subtitles: selectedServer?.subtitles ?? [],
    selectedSubtitleId,
    activeSubtitleLabel,
    activeCueText,
    subtitleDelaySec,
    setSubtitleDelaySec,
    subtitleError,
    playbackRate,
    setSpeed,
    fitMode,
    cycleFitMode,
    nightDim,
    setNightDim,
    locked,
    setLocked,
    controlsVisible,
    setControlsVisible,
    resetControlsTimer,
    activeDialog,
    setActiveDialog,
    isFullscreen,
    toggleFullscreen,
    enterLandscapeFullscreen,
    isMobileViewport,
    isPortrait,
    orientationStatus,
    viewportSize,
    restoreOrientation,
    isPipSupported,
    isPipActive,
    togglePictureInPicture,
    togglePlay,
    seekBy,
    seekTo,
    selectServer,
    selectQualityLevel,
    selectAudioTrack,
    selectSubtitleTrack,
    retryPlayback,
  };
}
