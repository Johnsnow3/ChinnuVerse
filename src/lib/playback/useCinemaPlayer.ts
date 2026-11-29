"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui/ToastProvider";
import {
  COMPLETION_THRESHOLD,
  getAdjacentEpisodes,
  getPlaybackProgress,
  getUserPreferences,
  pickBestInitialVariant,
  resetPlaybackProgress,
  savePlaybackProgress,
  saveUserPreferences,
  type PlayerUserPreferences,
  type SubtitleFontSize,
} from "@/lib/playback/progress-store";
import {
  computeAspectMetrics,
  exitDocumentFullscreen,
  getVendorFullscreenElement,
  lockLandscapeOrientationIfSupported,
  pickAlternateRecoverableVariant,
  readBufferedAhead,
  requestElementFullscreen,
  safePlayVideo,
  unlockOrientationSafely,
  type VideoDimensions,
  type VideoFitMode,
} from "@/lib/playback/player-utils";
import {
  getActiveCueText,
  parseVttCues,
  type VttCue,
} from "@/lib/subtitles/vtt-cue-parser";
import type {
  MediaResolutionBundle,
  PlaybackVariant,
  SubtitleTrack,
  TitleDetails,
} from "@/types/media";

export type ActivePlayerMenu = "none" | "quality" | "subtitles" | "speed";

export interface UseCinemaPlayerParams {
  details: TitleDetails;
  initialBundle: MediaResolutionBundle | null;
  initialFallbackUsed?: boolean;
  season: number;
  episode: number;
  initialQualityParam?: number | null;
  initialResolveError?: string | null;
}

export function useCinemaPlayer({
  details,
  initialBundle,
  initialFallbackUsed = false,
  season,
  episode,
  initialQualityParam = null,
  initialResolveError = null,
}: UseCinemaPlayerParams) {
  const router = useRouter();
  const { toast } = useToast();

  const containerRef = useRef<HTMLDivElement>(null);
  const videoElRef = useRef<HTMLVideoElement>(null);

  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seekFeedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSavedSecRef = useRef<number>(0);
  const triedUrlsRef = useRef<Set<string>>(new Set());
  const autoProviderFallbackTriedRef = useRef<boolean>(false);
  const resolveSeqRef = useRef<number>(0);
  const pendingSeekRestoreRef = useRef<{
    time: number;
    autoPlay: boolean;
    targetUrl: string;
  } | null>(null);
  const savedScrollYRef = useRef<number>(0);
  const prevOverflowRef = useRef<{ html: string; body: string } | null>(null);

  const episodeKey = `${details.provider}:${details.subjectId}:s${season}:e${episode}`;
  const lastEpisodeKeyRef = useRef<string>(episodeKey);

  // User preferences
  const [prefs, setPrefs] = useState<PlayerUserPreferences>(() => ({
    preferredQuality: 720,
    subtitleLanguage: null,
    subtitleFontSize: "md",
    subtitleBgOpacity: 0.75,
    autoplayNext: false,
    playbackSpeed: 1,
  }));

  // Media bundle & resolved streams
  const [bundle, setBundle] = useState<MediaResolutionBundle | null>(
    initialBundle
  );
  const [resolving, setResolving] = useState(false);
  const [resolveError, setResolveError] = useState<string | null>(
    initialResolveError
  );
  const [fallbackUsed, setFallbackUsed] = useState(initialFallbackUsed);
  const [switchingStatus, setSwitchingStatus] = useState<string | null>(null);

  const [selectedVariant, setSelectedVariant] =
    useState<PlaybackVariant | null>(() => {
      if (!initialBundle) return null;
      return pickBestInitialVariant(
        initialBundle.streams,
        initialQualityParam ?? 720
      );
    });

  // Playback runtime state synchronized with <video>
  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(
    Boolean(initialBundle?.streams?.length)
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [isSeeking, setIsSeeking] = useState(false);
  const [isEnded, setIsEnded] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedTime, setBufferedTime] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [videoDimensions, setVideoDimensions] =
    useState<VideoDimensions | null>(null);
  const [fitMode, setFitMode] = useState<VideoFitMode>("contain");

  // Fullscreen & immersive mode state
  const [nativeFullscreen, setNativeFullscreen] = useState(false);
  const [fallbackFullscreen, setFallbackFullscreen] = useState(false);
  const isImmersive = nativeFullscreen || fallbackFullscreen;
  const [pipSupported, setPipSupported] = useState(false);

  // Overlay visibility, menus & drawers
  const [controlsVisible, setControlsVisible] = useState(true);
  const [activeMenu, setActiveMenu] = useState<ActivePlayerMenu>("none");
  const [helpOpen, setHelpOpen] = useState(false);
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [episodesOverlayOpen, setEpisodesOverlayOpen] = useState(false);
  const [resumePromptSec, setResumePromptSec] = useState<number | null>(null);
  const [autoplayCountdown, setAutoplayCountdown] = useState<number | null>(
    null
  );
  const [seekFeedback, setSeekFeedback] = useState<{
    dir: "back" | "forward";
    amount: number;
  } | null>(null);

  // Subtitles state
  const [selectedTrack, setSelectedTrack] = useState<SubtitleTrack | null>(null);
  const [subCues, setSubCues] = useState<VttCue[]>([]);
  const [subError, setSubError] = useState<string | null>(null);
  const [subLoading, setSubLoading] = useState(false);
  const [subOffsetMs, setSubOffsetMs] = useState(0);

  const detailPath = details.detailPath || bundle?.detailPath || "";
  const isSeries = details.mediaType === "series";
  const detailHref = isSeries
    ? `/series/${encodeURIComponent(details.provider)}/${encodeURIComponent(details.subjectId)}`
    : `/movie/${encodeURIComponent(details.provider)}/${encodeURIComponent(details.subjectId)}`;

  const adjacent = useMemo(
    () =>
      isSeries
        ? getAdjacentEpisodes(details.seasons, season, episode)
        : { prev: null, next: null },
    [isSeries, details.seasons, season, episode]
  );

  const aspectMetrics = useMemo(
    () => computeAspectMetrics(videoDimensions),
    [videoDimensions]
  );

  // Hydrate client preferences & PiP availability once
  useEffect(() => {
    const storedPrefs = getUserPreferences();
    setPrefs(storedPrefs);
    setPlaybackSpeed(storedPrefs.playbackSpeed);
    setPipSupported(
      typeof document !== "undefined" && Boolean(document.pictureInPictureEnabled)
    );
    if (initialBundle && !initialQualityParam && storedPrefs.preferredQuality) {
      const preferredPick = pickBestInitialVariant(
        initialBundle.streams,
        storedPrefs.preferredQuality
      );
      if (preferredPick) {
        setSelectedVariant(preferredPick);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reset playback state cleanly whenever navigating to a different episode/title or receiving new initialBundle
  useEffect(() => {
    const storedPrefs = getUserPreferences();
    const isEpisodeSwitch = lastEpisodeKeyRef.current !== episodeKey;
    lastEpisodeKeyRef.current = episodeKey;

    if (isEpisodeSwitch) {
      resolveSeqRef.current += 1;
      triedUrlsRef.current = new Set();
      autoProviderFallbackTriedRef.current = false;
      pendingSeekRestoreRef.current = null;
      lastSavedSecRef.current = 0;

      setBundle(initialBundle);
      setFallbackUsed(initialFallbackUsed);
      setResolveError(initialResolveError);
      setPlaybackError(null);
      setSwitchingStatus(null);
      setResolving(false);
      setCurrentTime(0);
      setDuration(0);
      setBufferedTime(0);
      setVideoDimensions(null);
      setIsPlaying(false);
      setIsBuffering(false);
      setIsSeeking(false);
      setIsEnded(false);
      setAutoplayCountdown(null);
      setActiveMenu("none");
      setEpisodesOverlayOpen(false);
      setSelectedTrack(null);
      setSubCues([]);
      setSubError(null);

      const picked = initialBundle
        ? pickBestInitialVariant(
            initialBundle.streams,
            initialQualityParam ?? storedPrefs.preferredQuality
          )
        : null;
      setSelectedVariant(picked);
      setIsInitialLoading(Boolean(picked));
    }

    const saved = getPlaybackProgress(
      details.provider,
      details.subjectId,
      season,
      episode
    );
    if (saved && saved.positionSeconds >= 15 && !saved.completed) {
      setResumePromptSec(saved.positionSeconds);
    } else {
      setResumePromptSec(null);
    }
  }, [
    episodeKey,
    details.provider,
    details.subjectId,
    season,
    episode,
    initialBundle,
    initialFallbackUsed,
    initialQualityParam,
    initialResolveError,
  ]);

  // Restore preferred subtitle language when captions list arrives
  useEffect(() => {
    const captions = bundle?.captions ?? [];
    if (captions.length === 0 || !prefs.subtitleLanguage) return;
    const match = captions.find(
      (c) =>
        c.languageCode.toLowerCase() === prefs.subtitleLanguage?.toLowerCase()
    );
    if (match) {
      setSelectedTrack(match);
    }
  }, [bundle, prefs.subtitleLanguage]);

  // Fetch & parse WebVTT cues whenever selectedTrack or subOffsetMs changes
  useEffect(() => {
    if (!selectedTrack) {
      setSubCues([]);
      setSubError(null);
      setSubLoading(false);
      return;
    }

    const controller = new AbortController();
    setSubLoading(true);
    setSubError(null);

    const apiUrl = `/api/subtitles/vtt?url=${encodeURIComponent(
      selectedTrack.url
    )}&offsetMs=${subOffsetMs}`;

    fetch(apiUrl, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.text();
      })
      .then((vttText) => {
        if (controller.signal.aborted) return;
        setSubCues(parseVttCues(vttText));
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setSubCues([]);
        setSubError("Subtitles unavailable");
      })
      .finally(() => {
        if (!controller.signal.aborted) setSubLoading(false);
      });

    return () => controller.abort();
  }, [selectedTrack, subOffsetMs]);

  const activeSubtitleText = useMemo(
    () => (selectedTrack ? getActiveCueText(subCues, currentTime) : ""),
    [selectedTrack, subCues, currentTime]
  );

  const persistCurrentProgress = useCallback(
    (forceTime?: number, forceDuration?: number) => {
      const vid = videoElRef.current;
      const pos = forceTime ?? vid?.currentTime ?? currentTime;
      const dur = forceDuration ?? vid?.duration ?? duration;
      if (!Number.isFinite(dur) || dur <= 0 || pos < 5) return;
      savePlaybackProgress({
        item: details,
        positionSeconds: pos,
        durationSeconds: dur,
        season,
        episode,
        completionThreshold: COMPLETION_THRESHOLD,
      });
      lastSavedSecRef.current = pos;
    },
    [details, season, episode, currentTime, duration]
  );

  const reResolveMedia = useCallback(
    async (forceFallbackProvider = false) => {
      const seq = ++resolveSeqRef.current;
      setResolving(true);
      setResolveError(null);
      setPlaybackError(null);
      if (forceFallbackProvider) {
        setSwitchingStatus("Switching source provider...");
      }

      const nextProvider = forceFallbackProvider
        ? details.provider === "moviebox"
          ? "jsmoviebox"
          : "moviebox"
        : details.provider;

      try {
        const qs = new URLSearchParams({
          provider: nextProvider,
          subjectId: details.subjectId,
          detailPath,
          season: String(season),
          episode: String(episode),
        });
        const res = await fetch(`/api/media/resolve?${qs.toString()}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const nextBundle = (await res.json()) as MediaResolutionBundle & {
          fallbackUsed?: boolean;
        };

        if (seq !== resolveSeqRef.current) return;

        setBundle(nextBundle);
        setFallbackUsed(
          Boolean(nextBundle.fallbackUsed || forceFallbackProvider)
        );
        const picked = pickBestInitialVariant(
          nextBundle.streams,
          prefs.preferredQuality
        );
        setSelectedVariant(picked);
        if (!picked) {
          setSwitchingStatus(null);
          setResolveError(
            "No playable stream variants were returned for this title."
          );
        }
      } catch {
        if (seq !== resolveSeqRef.current) return;
        setSwitchingStatus(null);
        setResolveError("Unable to resolve playback stream. Please try again.");
      } finally {
        if (seq === resolveSeqRef.current) {
          setResolving(false);
        }
      }
    },
    [detailPath, details.provider, details.subjectId, episode, prefs.preferredQuality, season]
  );

  const switchQuality = useCallback(
    (variant: PlaybackVariant) => {
      const el = videoElRef.current;
      const savedTime = el?.currentTime || currentTime;
      const wasPlaying = el ? !el.paused : isPlaying;

      if (el && savedTime > 0 && variant.url !== selectedVariant?.url) {
        pendingSeekRestoreRef.current = {
          time: savedTime,
          autoPlay: wasPlaying,
          targetUrl: variant.url,
        };
      }

      setSwitchingStatus(`Switching to ${variant.label}...`);
      setSelectedVariant(variant);
      setActiveMenu("none");
      setIsInitialLoading(true);
      if (variant.quality) {
        setPrefs(saveUserPreferences({ preferredQuality: variant.quality }));
      }
      toast({
        title: `Quality switched to ${variant.label}`,
        description:
          variant.codec?.toLowerCase() === "hevc"
            ? "HEVC codec — switch to H.264 if unsupported"
            : undefined,
        tone: "info",
      });
    },
    [currentTime, isPlaying, selectedVariant?.url, toast]
  );

  // Latest-state ref so HTML5 media event listeners never capture stale closures
  const latestRef = useRef({
    details,
    season,
    episode,
    adjacentNext: adjacent.next,
    autoplayNext: prefs.autoplayNext,
    playbackSpeed,
    selectedVariant,
    bundle,
    fallbackUsed,
    detailPath,
    duration,
    currentTime,
    persistCurrentProgress,
    reResolveMedia,
    isSeries,
  });
  latestRef.current = {
    details,
    season,
    episode,
    adjacentNext: adjacent.next,
    autoplayNext: prefs.autoplayNext,
    playbackSpeed,
    selectedVariant,
    bundle,
    fallbackUsed,
    detailPath,
    duration,
    currentTime,
    persistCurrentProgress,
    reResolveMedia,
    isSeries,
  };

  // Attach synchronized native HTMLMediaElement listeners
  useEffect(() => {
    const el = videoElRef.current;
    if (!el) return;

    const syncDurationAndDimensions = () => {
      const rawDur = el.duration;
      if (Number.isFinite(rawDur) && rawDur > 0) {
        setDuration(rawDur);
      }
      if (el.videoWidth > 0 && el.videoHeight > 0) {
        setVideoDimensions((prev) =>
          prev?.width === el.videoWidth && prev?.height === el.videoHeight
            ? prev
            : { width: el.videoWidth, height: el.videoHeight }
        );
      }
    };

    const applyPendingRestoreIfReady = () => {
      const pending = pendingSeekRestoreRef.current;
      if (!pending) return;
      if (
        latestRef.current.selectedVariant?.url &&
        pending.targetUrl !== latestRef.current.selectedVariant.url
      ) {
        return;
      }
      const dur = Number.isFinite(el.duration) ? el.duration : 0;
      const safeTime =
        dur > 0 ? Math.min(Math.max(0, pending.time), Math.max(0, dur - 0.25)) : pending.time;
      if (safeTime > 0 && Number.isFinite(safeTime)) {
        try {
          el.currentTime = safeTime;
          setCurrentTime(safeTime);
        } catch {
          // Ignore seek errors before media becomes seekable
        }
      }
      if (pending.autoPlay) {
        safePlayVideo(el);
      }
      pendingSeekRestoreRef.current = null;
    };

    const onLoadStart = () => {
      setIsInitialLoading(true);
    };

    const onLoadedMetadata = () => {
      syncDurationAndDimensions();
      el.playbackRate = latestRef.current.playbackSpeed;
      applyPendingRestoreIfReady();
    };

    const onDurationChange = () => {
      syncDurationAndDimensions();
    };

    const onLoadedData = () => {
      syncDurationAndDimensions();
      setIsInitialLoading(false);
      setSwitchingStatus(null);
      applyPendingRestoreIfReady();
    };

    const onCanPlay = () => {
      syncDurationAndDimensions();
      setIsInitialLoading(false);
      setIsBuffering(false);
      setSwitchingStatus(null);
      applyPendingRestoreIfReady();
    };

    const onResize = () => {
      syncDurationAndDimensions();
    };

    const onProgress = () => {
      setBufferedTime(readBufferedAhead(el));
    };

    const onPlay = () => {
      setIsPlaying(true);
      setIsEnded(false);
      setIsInitialLoading(false);
      setPlaybackError(null);
      setSwitchingStatus(null);
    };

    const onPlaying = () => {
      syncDurationAndDimensions();
      setIsPlaying(true);
      setIsBuffering(false);
      setIsSeeking(false);
      setIsInitialLoading(false);
      setPlaybackError(null);
      setSwitchingStatus(null);
    };

    const onPause = () => {
      setIsPlaying(false);
      setIsBuffering(false);
      latestRef.current.persistCurrentProgress();
    };

    const onWaiting = () => {
      setIsBuffering(true);
    };

    const onSeeking = () => {
      setIsSeeking(true);
    };

    const onSeeked = () => {
      setIsSeeking(false);
      setIsBuffering(false);
      setCurrentTime(el.currentTime || 0);
    };

    const onTimeUpdate = () => {
      const ct = Number.isFinite(el.currentTime) ? el.currentTime : 0;
      setCurrentTime(ct);
      syncDurationAndDimensions();
      setBufferedTime(readBufferedAhead(el));
      if (Math.abs(ct - lastSavedSecRef.current) >= 15) {
        latestRef.current.persistCurrentProgress(
          ct,
          Number.isFinite(el.duration) && el.duration > 0
            ? el.duration
            : latestRef.current.duration
        );
      }
    };

    const onVolumeChange = () => {
      setVolume(el.volume);
      setMuted(el.muted);
    };

    const onRateChange = () => {
      if (Number.isFinite(el.playbackRate) && el.playbackRate > 0) {
        setPlaybackSpeed(el.playbackRate);
      }
    };

    const onEnded = () => {
      const dur =
        Number.isFinite(el.duration) && el.duration > 0
          ? el.duration
          : latestRef.current.duration;
      setIsPlaying(false);
      setIsBuffering(false);
      setIsEnded(true);
      if (dur > 0) {
        latestRef.current.persistCurrentProgress(dur, dur);
      }
      if (
        latestRef.current.isSeries &&
        latestRef.current.adjacentNext &&
        latestRef.current.autoplayNext
      ) {
        setAutoplayCountdown(5);
      }
    };

    const onError = () => {
      const currentVariant = latestRef.current.selectedVariant;
      if (!currentVariant || !el.getAttribute("src")) return;

      setIsBuffering(false);
      setIsInitialLoading(false);
      setIsSeeking(false);
      setIsPlaying(false);

      triedUrlsRef.current.add(currentVariant.url);

      // Preserve position before attempting bounded automatic recovery
      const savedPos = el.currentTime || latestRef.current.currentTime;
      const altVariant = pickAlternateRecoverableVariant(
        latestRef.current.bundle?.streams ?? [],
        currentVariant,
        triedUrlsRef.current
      );

      if (altVariant) {
        if (savedPos > 0) {
          pendingSeekRestoreRef.current = {
            time: savedPos,
            autoPlay: true,
            targetUrl: altVariant.url,
          };
        }
        setSwitchingStatus(`Switching to ${altVariant.label}...`);
        setSelectedVariant(altVariant);
        return;
      }

      if (
        !autoProviderFallbackTriedRef.current &&
        !latestRef.current.fallbackUsed &&
        latestRef.current.detailPath
      ) {
        autoProviderFallbackTriedRef.current = true;
        void latestRef.current.reResolveMedia(true);
        return;
      }

      setSwitchingStatus(null);
      const code = el.error?.code;
      if (code === 4) {
        setPlaybackError(
          currentVariant.codec?.toLowerCase() === "hevc"
            ? "This quality uses HEVC encoding, which is unsupported in this browser. Switch to an H.264 stream (480p/720p/1080p)."
            : "Media format or source URL is unsupported or expired."
        );
      } else {
        setPlaybackError(
          "Stream playback failed. Retry, switch quality, or try the fallback provider."
        );
      }
    };

    el.addEventListener("loadstart", onLoadStart);
    el.addEventListener("loadedmetadata", onLoadedMetadata);
    el.addEventListener("durationchange", onDurationChange);
    el.addEventListener("loadeddata", onLoadedData);
    el.addEventListener("canplay", onCanPlay);
    el.addEventListener("resize", onResize);
    el.addEventListener("progress", onProgress);
    el.addEventListener("play", onPlay);
    el.addEventListener("playing", onPlaying);
    el.addEventListener("pause", onPause);
    el.addEventListener("waiting", onWaiting);
    el.addEventListener("seeking", onSeeking);
    el.addEventListener("seeked", onSeeked);
    el.addEventListener("timeupdate", onTimeUpdate);
    el.addEventListener("volumechange", onVolumeChange);
    el.addEventListener("ratechange", onRateChange);
    el.addEventListener("ended", onEnded);
    el.addEventListener("error", onError);

    // Sync immediately if metadata was already cached before listener attach
    if (el.readyState >= 1) {
      syncDurationAndDimensions();
      el.playbackRate = latestRef.current.playbackSpeed;
    }

    const onPageHide = () => latestRef.current.persistCurrentProgress();
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("beforeunload", onPageHide);

    return () => {
      latestRef.current.persistCurrentProgress();
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("beforeunload", onPageHide);
      el.removeEventListener("loadstart", onLoadStart);
      el.removeEventListener("loadedmetadata", onLoadedMetadata);
      el.removeEventListener("durationchange", onDurationChange);
      el.removeEventListener("loadeddata", onLoadedData);
      el.removeEventListener("canplay", onCanPlay);
      el.removeEventListener("resize", onResize);
      el.removeEventListener("progress", onProgress);
      el.removeEventListener("play", onPlay);
      el.removeEventListener("playing", onPlaying);
      el.removeEventListener("pause", onPause);
      el.removeEventListener("waiting", onWaiting);
      el.removeEventListener("seeking", onSeeking);
      el.removeEventListener("seeked", onSeeked);
      el.removeEventListener("timeupdate", onTimeUpdate);
      el.removeEventListener("volumechange", onVolumeChange);
      el.removeEventListener("ratechange", onRateChange);
      el.removeEventListener("ended", onEnded);
      el.removeEventListener("error", onError);
    };
  }, []);

  // Update <video> src whenever selectedVariant changes
  useEffect(() => {
    const el = videoElRef.current;
    if (!el) return;

    if (!selectedVariant?.url) {
      if (el.hasAttribute("src")) {
        el.removeAttribute("src");
        try {
          el.load();
        } catch {
          // Ignore in test stubs
        }
      }
      setIsInitialLoading(false);
      return;
    }

    setPlaybackError(null);
    setIsEnded(false);
    setIsInitialLoading(true);
    if (el.getAttribute("src") !== selectedVariant.url) {
      el.src = selectedVariant.url;
      try {
        el.load();
      } catch {
        // Ignore in test environments
      }
    }
  }, [selectedVariant]);

  // Keep playbackRate in sync if preferences hydrate after metadata
  useEffect(() => {
    const el = videoElRef.current;
    if (el && Number.isFinite(playbackSpeed) && playbackSpeed > 0) {
      el.playbackRate = playbackSpeed;
    }
  }, [playbackSpeed]);

  // Autoplay-next countdown tick
  useEffect(() => {
    if (autoplayCountdown === null) return;
    if (autoplayCountdown <= 0 && adjacent.next) {
      const qs = new URLSearchParams({
        detailPath,
        season: String(adjacent.next.season),
        episode: String(adjacent.next.episode),
      });
      router.push(
        `/watch/${encodeURIComponent(details.provider)}/${encodeURIComponent(
          details.subjectId
        )}?${qs.toString()}`
      );
      return;
    }
    const timer = setTimeout(() => {
      setAutoplayCountdown((c) => (c !== null ? c - 1 : null));
    }, 1000);
    return () => clearTimeout(timer);
  }, [
    autoplayCountdown,
    adjacent.next,
    detailPath,
    details.provider,
    details.subjectId,
    router,
  ]);

  // Controls visibility / auto-hide timer
  const controlsPinnedOpen =
    !isPlaying ||
    activeMenu !== "none" ||
    episodesOverlayOpen ||
    isSeeking ||
    isBuffering ||
    isInitialLoading ||
    isEnded ||
    resumePromptSec !== null ||
    Boolean(playbackError || resolveError);

  const scheduleAutoHide = useCallback(() => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    setControlsVisible(true);
    if (
      isPlaying &&
      activeMenu === "none" &&
      !episodesOverlayOpen &&
      !isSeeking
    ) {
      hideTimerRef.current = setTimeout(() => {
        setControlsVisible(false);
      }, 3200);
    }
  }, [isPlaying, activeMenu, episodesOverlayOpen, isSeeking]);

  useEffect(() => {
    scheduleAutoHide();
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, [scheduleAutoHide]);

  const triggerSeekFeedback = useCallback(
    (dir: "back" | "forward", amount = 10) => {
      if (seekFeedbackTimerRef.current) {
        clearTimeout(seekFeedbackTimerRef.current);
      }
      setSeekFeedback({ dir, amount });
      seekFeedbackTimerRef.current = setTimeout(() => {
        setSeekFeedback(null);
      }, 650);
    },
    []
  );

  // Clean up transient timers
  useEffect(() => {
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      if (seekFeedbackTimerRef.current) clearTimeout(seekFeedbackTimerRef.current);
    };
  }, []);

  // Track native fullscreen changes across browsers
  useEffect(() => {
    const onFsChange = () => {
      const fsEl = getVendorFullscreenElement();
      const active = Boolean(fsEl);
      setNativeFullscreen(active);
      if (!active) {
        setFallbackFullscreen(false);
        setEpisodesOverlayOpen(false);
        unlockOrientationSafely();
      }
    };
    document.addEventListener("fullscreenchange", onFsChange);
    document.addEventListener("webkitfullscreenchange", onFsChange);
    document.addEventListener("mozfullscreenchange", onFsChange);
    return () => {
      document.removeEventListener("fullscreenchange", onFsChange);
      document.removeEventListener("webkitfullscreenchange", onFsChange);
      document.removeEventListener("mozfullscreenchange", onFsChange);
    };
  }, []);

  // Lock body scrolling during immersive playback & restore layout + scroll on exit
  useEffect(() => {
    if (typeof document === "undefined" || typeof window === "undefined") {
      return;
    }
    if (isImmersive) {
      savedScrollYRef.current = window.scrollY;
      prevOverflowRef.current = {
        html: document.documentElement.style.overflow,
        body: document.body.style.overflow,
      };
      document.documentElement.style.overflow = "hidden";
      document.body.style.overflow = "hidden";
    } else if (prevOverflowRef.current) {
      document.documentElement.style.overflow = prevOverflowRef.current.html;
      document.body.style.overflow = prevOverflowRef.current.body;
      prevOverflowRef.current = null;
      const restoreY = savedScrollYRef.current;
      try {
        window.scrollTo({ top: restoreY, behavior: "instant" as ScrollBehavior });
      } catch {
        window.scrollTo(0, restoreY);
      }
    }
  }, [isImmersive]);

  // Safety cleanup on component unmount
  useEffect(() => {
    return () => {
      if (prevOverflowRef.current && typeof document !== "undefined") {
        document.documentElement.style.overflow = prevOverflowRef.current.html;
        document.body.style.overflow = prevOverflowRef.current.body;
        prevOverflowRef.current = null;
      }
      unlockOrientationSafely();
      void exitDocumentFullscreen();
    };
  }, []);

  // Reposition menus neatly on viewport rotation/resize
  useEffect(() => {
    const onOrientationOrResize = () => {
      scheduleAutoHide();
    };
    window.addEventListener("orientationchange", onOrientationOrResize);
    window.addEventListener("resize", onOrientationOrResize);
    return () => {
      window.removeEventListener("orientationchange", onOrientationOrResize);
      window.removeEventListener("resize", onOrientationOrResize);
    };
  }, [scheduleAutoHide]);

  const togglePlay = useCallback(() => {
    const el = videoElRef.current;
    if (!el || !selectedVariant) return;
    setResumePromptSec(null);
    if (el.paused) {
      safePlayVideo(el);
    } else {
      el.pause();
    }
    scheduleAutoHide();
  }, [selectedVariant, scheduleAutoHide]);

  const seekTo = useCallback(
    (nextTime: number) => {
      const el = videoElRef.current;
      if (!el) return;
      const maxDur =
        Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration;
      const clamped = Math.max(
        0,
        maxDur > 0 ? Math.min(maxDur, nextTime) : nextTime
      );
      try {
        el.currentTime = clamped;
      } catch {
        // Ignore seek errors when element isn't ready
      }
      setCurrentTime(clamped);
      scheduleAutoHide();
    },
    [duration, scheduleAutoHide]
  );

  const seekBy = useCallback(
    (deltaSec: number) => {
      const el = videoElRef.current;
      if (!el) return;
      const maxDur =
        Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration;
      const baseTime = Number.isFinite(el.currentTime) ? el.currentTime : currentTime;
      const next =
        maxDur > 0
          ? Math.min(maxDur, Math.max(0, baseTime + deltaSec))
          : Math.max(0, baseTime + deltaSec);
      try {
        el.currentTime = next;
      } catch {
        // Ignore
      }
      setCurrentTime(next);
      triggerSeekFeedback(deltaSec < 0 ? "back" : "forward", Math.abs(deltaSec));
      scheduleAutoHide();
    },
    [currentTime, duration, scheduleAutoHide, triggerSeekFeedback]
  );

  const toggleMute = useCallback(() => {
    const el = videoElRef.current;
    if (!el) return;
    el.muted = !el.muted;
    setMuted(el.muted);
    scheduleAutoHide();
  }, [scheduleAutoHide]);

  const setVolumeLevel = useCallback(
    (nextVol: number) => {
      const clamped = Math.max(0, Math.min(1, nextVol));
      const el = videoElRef.current;
      if (el) {
        el.volume = clamped;
        el.muted = clamped === 0;
      }
      setVolume(clamped);
      setMuted(clamped === 0);
      scheduleAutoHide();
    },
    [scheduleAutoHide]
  );

  const setSpeed = useCallback(
    (sp: number) => {
      if (videoElRef.current) videoElRef.current.playbackRate = sp;
      setPlaybackSpeed(sp);
      setPrefs(saveUserPreferences({ playbackSpeed: sp }));
      setActiveMenu("none");
      scheduleAutoHide();
    },
    [scheduleAutoHide]
  );

  const exitImmersive = useCallback(async () => {
    await exitDocumentFullscreen();
    setNativeFullscreen(false);
    setFallbackFullscreen(false);
    setEpisodesOverlayOpen(false);
    setActiveMenu("none");
    unlockOrientationSafely();
  }, []);

  const enterImmersive = useCallback(async () => {
    const container = containerRef.current;
    const enteredNative = await requestElementFullscreen(container);
    if (enteredNative) {
      setNativeFullscreen(true);
    } else {
      // Fallback immersive cinema mode when native Fullscreen API is unsupported/denied (e.g. iOS Safari)
      setFallbackFullscreen(true);
    }

    const isTouchDevice =
      typeof window !== "undefined" &&
      Boolean(window.matchMedia?.("(pointer: coarse)")?.matches);
    if (isTouchDevice && !aspectMetrics.isPortrait) {
      void lockLandscapeOrientationIfSupported();
    }
    scheduleAutoHide();
  }, [aspectMetrics.isPortrait, scheduleAutoHide]);

  const toggleFullscreen = useCallback(async () => {
    if (isImmersive || getVendorFullscreenElement()) {
      await exitImmersive();
    } else {
      await enterImmersive();
    }
  }, [enterImmersive, exitImmersive, isImmersive]);

  const togglePiP = useCallback(async () => {
    const el = videoElRef.current;
    if (!el || !document.pictureInPictureEnabled) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await el.requestPictureInPicture();
      }
    } catch {
      toast({ title: "Picture-in-Picture unavailable", tone: "warning" });
    }
  }, [toast]);

  // Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      // Allow seeking via keyboard on range slider only for non-navigation keys
      if (inInput) return;

      const key = e.key.toLowerCase();
      if (e.key === " " || key === "k") {
        e.preventDefault();
        togglePlay();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        seekBy(-10);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        seekBy(10);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setVolumeLevel((videoElRef.current?.volume ?? volume) + 0.1);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setVolumeLevel((videoElRef.current?.volume ?? volume) - 0.1);
      } else if (key === "m") {
        e.preventDefault();
        toggleMute();
      } else if (key === "f") {
        e.preventDefault();
        void toggleFullscreen();
      } else if (key === "c") {
        e.preventDefault();
        const captions = bundle?.captions ?? [];
        if (selectedTrack) {
          setSelectedTrack(null);
          toast({ title: "Subtitles Off", tone: "info" });
        } else if (captions.length > 0) {
          const preferred =
            captions.find(
              (c) =>
                c.languageCode.toLowerCase() ===
                (prefs.subtitleLanguage || "en").toLowerCase()
            ) ?? captions[0]!;
          setSelectedTrack(preferred);
          toast({
            title: `Subtitles: ${preferred.languageLabel}`,
            tone: "info",
          });
        }
      } else if (e.key === "Escape") {
        if (activeMenu !== "none") {
          setActiveMenu("none");
        } else if (episodesOverlayOpen) {
          setEpisodesOverlayOpen(false);
        } else if (fallbackFullscreen) {
          void exitImmersive();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    activeMenu,
    bundle,
    episodesOverlayOpen,
    exitImmersive,
    fallbackFullscreen,
    prefs.subtitleLanguage,
    seekBy,
    selectedTrack,
    setVolumeLevel,
    toast,
    toggleFullscreen,
    toggleMute,
    togglePlay,
    volume,
  ]);

  const resumePlayback = useCallback(() => {
    if (resumePromptSec === null) return;
    const el = videoElRef.current;
    if (el) el.currentTime = resumePromptSec;
    setCurrentTime(resumePromptSec);
    setResumePromptSec(null);
    safePlayVideo(el);
  }, [resumePromptSec]);

  const startOverPlayback = useCallback(() => {
    const el = videoElRef.current;
    if (el) el.currentTime = 0;
    setCurrentTime(0);
    resetPlaybackProgress(details.provider, details.subjectId, season, episode);
    setResumePromptSec(null);
    safePlayVideo(el);
  }, [details.provider, details.subjectId, season, episode]);

  const replayVideo = useCallback(() => {
    const el = videoElRef.current;
    if (el) {
      el.currentTime = 0;
      safePlayVideo(el);
    }
    setCurrentTime(0);
    setIsEnded(false);
  }, []);

  const makeWatchUrl = useCallback(
    (s: number, e: number) => {
      const qs = new URLSearchParams({
        detailPath,
        season: String(s),
        episode: String(e),
      });
      return `/watch/${encodeURIComponent(details.provider)}/${encodeURIComponent(
        details.subjectId
      )}?${qs.toString()}`;
    },
    [detailPath, details.provider, details.subjectId]
  );

  const selectSubtitleTrack = useCallback(
    (track: SubtitleTrack | null) => {
      setSelectedTrack(track);
      setPrefs(
        saveUserPreferences({
          subtitleLanguage: track ? track.languageCode : null,
        })
      );
      setActiveMenu("none");
    },
    []
  );

  const updateSubtitleStyle = useCallback(
    (patch: {
      subtitleFontSize?: SubtitleFontSize;
      subtitleBgOpacity?: number;
    }) => {
      setPrefs(saveUserPreferences(patch));
    },
    []
  );

  const updateAutoplayNext = useCallback((next: boolean) => {
    setPrefs(saveUserPreferences({ autoplayNext: next }));
  }, []);

  return {
    // Refs
    containerRef,
    videoElRef,

    // Context
    bundle,
    detailPath,
    detailHref,
    isSeries,
    adjacent,
    makeWatchUrl,

    // Playback state
    prefs,
    selectedVariant,
    resolving,
    resolveError,
    fallbackUsed,
    switchingStatus,
    isInitialLoading,
    isPlaying,
    isBuffering,
    isSeeking,
    isEnded,
    playbackError,
    currentTime,
    duration,
    bufferedTime,
    volume,
    muted,
    playbackSpeed,
    videoDimensions,
    aspectMetrics,
    fitMode,
    setFitMode,

    // Fullscreen & UI overlays
    isImmersive,
    nativeFullscreen,
    fallbackFullscreen,
    pipSupported,
    controlsVisible: controlsVisible || controlsPinnedOpen,
    activeMenu,
    setActiveMenu,
    helpOpen,
    setHelpOpen,
    downloadOpen,
    setDownloadOpen,
    episodesOverlayOpen,
    setEpisodesOverlayOpen,
    resumePromptSec,
    autoplayCountdown,
    setAutoplayCountdown,
    seekFeedback,

    // Subtitles
    selectedTrack,
    activeSubtitleText,
    subError,
    subLoading,
    subOffsetMs,
    setSubOffsetMs,

    // Actions
    scheduleAutoHide,
    setControlsVisible,
    togglePlay,
    seekTo,
    seekBy,
    toggleMute,
    setVolumeLevel,
    setSpeed,
    switchQuality,
    reResolveMedia,
    toggleFullscreen,
    exitImmersive,
    togglePiP,
    resumePlayback,
    startOverPlayback,
    replayVideo,
    selectSubtitleTrack,
    updateSubtitleStyle,
    updateAutoplayNext,
  };
}
