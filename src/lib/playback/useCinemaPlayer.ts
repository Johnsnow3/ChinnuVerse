"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui/ToastProvider";
import {
  COMPLETION_THRESHOLD,
  DEFAULT_USER_PREFERENCES,
  getAdjacentEpisodes,
  getPlaybackProgress,
  getUserPreferences,
  resetPlaybackProgress,
  resolveInitialVariantWithNotice,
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
  ProviderKey,
  SubtitleTrack,
  TitleDetails,
} from "@/types/media";

export type ActivePlayerMenu = "none" | "quality" | "subtitles" | "speed";

export type StreamStage =
  | "resolving"
  | "source_ready"
  | "url_assigned"
  | "loading_metadata"
  | "buffering"
  | "playing"
  | "paused"
  | "ended"
  | "error";

export interface MediaProbeDiagnostics {
  ok: boolean;
  statusCode: number | null;
  contentType: string | null;
  contentLength: string | null;
  acceptRanges: string | null;
  contentRange: string | null;
  host?: string;
  endpointLabel?: string;
  elapsedMs?: number;
  expiredLikely?: boolean;
  upstreamError?: string;
}

export interface PlaybackDiagnosticsSnapshot {
  provider: ProviderKey;
  endpointLabel: string | null;
  apiStatus: number | null;
  sourceCount: number;
  availableQualities: string[];
  selectedQuality: string | null;
  format: string | null;
  codec: string | null;
  phase: StreamStage;
  videoErrorCode: number | null;
  probe: MediaProbeDiagnostics | null;
  startupDurationMs: number | null;
  timeToPlayingMs: number | null;
  retryCount: number;
  freshUrlRetries: number;
  fallbackDecision: string;
}

function redactClientEndpoint(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return null;
  }
}

function classifyPlaybackErrorMessage(params: {
  provider: ProviderKey;
  qualityLabel: string;
  codec?: string;
  videoErrorCode?: number;
  probe?: MediaProbeDiagnostics | null;
}): string {
  const { provider, qualityLabel, codec, videoErrorCode, probe } = params;
  const status = probe?.statusCode ?? null;
  const ct = (probe?.contentType || "").toLowerCase();

  if (status === 401 || status === 410 || (status === 403 && probe?.expiredLikely)) {
    return `This source has expired (${provider} at ${qualityLabel}). Fetching a fresh source may help.`;
  }
  if (status === 403 || status === 429) {
    return `The media request was blocked (HTTP ${status} from ${provider} at ${qualityLabel}). Press Retry or try another quality manually.`;
  }
  if (
    (status !== null && status >= 500) ||
    probe?.upstreamError?.toLowerCase().includes("did not respond") ||
    probe?.upstreamError?.toLowerCase().includes("timed out")
  ) {
    return `Source resolved, but the video host did not respond (${provider} at ${qualityLabel}). Press Retry or pick another quality manually.`;
  }
  if (ct && (ct.includes("text/") || ct.includes("json") || ct.includes("html"))) {
    return `Source resolved, but the video host returned an invalid response instead of video (${provider} at ${qualityLabel}).`;
  }
  if (codec?.toLowerCase() === "hevc" && videoErrorCode === 4) {
    return `${qualityLabel} uses HEVC encoding. The browser could not decode this video format — select an H.264 quality manually or retry.`;
  }
  if ((status === 200 || status === 206) && (videoErrorCode === 3 || videoErrorCode === 4)) {
    return `The browser could not decode this video format (${qualityLabel}, ${provider}). Try another quality manually.`;
  }
  if (videoErrorCode === 4) {
    return `Stream format or signed URL at ${qualityLabel} (${provider}) failed to load. Press Retry or choose another quality manually.`;
  }
  if (videoErrorCode === 2) {
    return `Source resolved, but the video host did not respond at ${qualityLabel} (${provider}). Press Retry or check your connection.`;
  }
  return `Playback failed on ${provider} at ${qualityLabel}. Press Retry or select another quality manually.`;
}

export const MEDIA_STARTUP_GRACE_MS = 35_000;
export const MEDIA_PROGRESS_EXTENSION_MS = 15_000;
export const MAX_STARTUP_RETRIES_PER_ATTEMPT = 1;
export const MAX_FRESH_RESOLVE_RETRIES = 1;
export const STARTUP_RETRY_BACKOFF_MS = 2_000;

export interface UseCinemaPlayerParams {
  details: TitleDetails;
  initialBundle: MediaResolutionBundle | null;
  initialFallbackUsed?: boolean;
  season: number;
  episode: number;
  initialQualityParam?: number | null;
  initialResolveError?: string | null;
  startupGraceMs?: number;
}

export function useCinemaPlayer({
  details,
  initialBundle,
  initialFallbackUsed = false,
  season,
  episode,
  initialQualityParam = null,
  initialResolveError = null,
  startupGraceMs = MEDIA_STARTUP_GRACE_MS,
}: UseCinemaPlayerParams) {
  const router = useRouter();
  const { toast } = useToast();

  const containerRef = useRef<HTMLDivElement>(null);
  const videoElRef = useRef<HTMLVideoElement>(null);

  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seekFeedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startupWatchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const lastSavedSecRef = useRef<number>(0);
  const resolveSeqRef = useRef<number>(0);
  const resolvingRef = useRef<boolean>(false);
  const hasPlaybackStartedRef = useRef<boolean>(false);
  const playRequestedRef = useRef<boolean>(false);
  const startupRetriesRef = useRef<number>(0);
  const freshResolveRetriesRef = useRef<number>(0);
  const lastMediaProgressAtRef = useRef<number>(0);
  const startupStartedAtRef = useRef<number>(Date.now());
  const startupExtendedRef = useRef<boolean>(false);

  const pendingSeekRestoreRef = useRef<{
    time: number;
    autoPlay: boolean;
    targetUrl: string;
  } | null>(null);
  const savedScrollYRef = useRef<number>(0);
  const prevOverflowRef = useRef<{ html: string; body: string } | null>(null);

  const episodeKey = `${details.provider}:${details.subjectId}:s${season}:e${episode}`;
  const lastEpisodeKeyRef = useRef<string>(episodeKey);

  // User preferences (starts null = lowest available until user explicitly picks a quality)
  const [prefs, setPrefs] = useState<PlayerUserPreferences>(() => ({
    ...DEFAULT_USER_PREFERENCES,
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
  const [qualityNotice, setQualityNotice] = useState<string | null>(null);

  const initialPick = useMemo(
    () =>
      initialBundle
        ? resolveInitialVariantWithNotice(
            initialBundle.streams,
            initialQualityParam ?? null
          )
        : { variant: null, savedUnavailable: false },
    // Initial SSR hydration snapshot only; client preferences hydrate right after
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [selectedVariant, setSelectedVariant] =
    useState<PlaybackVariant | null>(initialPick.variant);

  // Explicit stage-aware playback runtime state synchronized with <video>
  const [streamStage, setStreamStage] = useState<StreamStage>(() => {
    if (initialResolveError) return "error";
    if (initialPick.variant) return "url_assigned";
    return "error";
  });
  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(
    Boolean(initialPick.variant)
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
  const [videoErrorCode, setVideoErrorCode] = useState<number | null>(null);
  const [probeDiagnostics, setProbeDiagnostics] =
    useState<MediaProbeDiagnostics | null>(null);
  const [startupDurationMs, setStartupDurationMs] = useState<number | null>(null);
  const [timeToPlayingMs, setTimeToPlayingMs] = useState<number | null>(null);
  const [retryCount, setRetryCount] = useState<number>(0);
  const [freshResolveCount, setFreshResolveCount] = useState<number>(0);
  const [apiStatus, setApiStatus] = useState<number | null>(
    initialBundle ? 200 : null
  );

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
  const [subRetryNonce, setSubRetryNonce] = useState(0);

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

  const clearStartupTimers = useCallback(() => {
    if (startupWatchdogRef.current) {
      clearTimeout(startupWatchdogRef.current);
      startupWatchdogRef.current = null;
    }
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  // Hydrate client preferences & PiP availability once
  useEffect(() => {
    const storedPrefs = getUserPreferences();
    setPrefs(storedPrefs);
    setPlaybackSpeed(storedPrefs.playbackSpeed);
    setPipSupported(
      typeof document !== "undefined" && Boolean(document.pictureInPictureEnabled)
    );

    if (initialBundle) {
      const targetPref = initialQualityParam ?? storedPrefs.preferredQuality;
      const { variant, savedUnavailable } = resolveInitialVariantWithNotice(
        initialBundle.streams,
        targetPref
      );
      if (variant) {
        setSelectedVariant(variant);
      }
      if (savedUnavailable && targetPref) {
        setQualityNotice(
          `${targetPref}p is unavailable for this title — playing lowest available (${variant?.label ?? "Standard"}).`
        );
      } else {
        setQualityNotice(null);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reset playback state cleanly when navigating to a different episode/title
  useEffect(() => {
    const storedPrefs = getUserPreferences();
    const isEpisodeSwitch = lastEpisodeKeyRef.current !== episodeKey;
    lastEpisodeKeyRef.current = episodeKey;

    if (isEpisodeSwitch) {
      clearStartupTimers();
      resolveSeqRef.current += 1;
      resolvingRef.current = false;
      hasPlaybackStartedRef.current = false;
      playRequestedRef.current = false;
      startupRetriesRef.current = 0;
      freshResolveRetriesRef.current = 0;
      startupExtendedRef.current = false;
      lastMediaProgressAtRef.current = Date.now();
      startupStartedAtRef.current = Date.now();
      pendingSeekRestoreRef.current = null;
      lastSavedSecRef.current = 0;

      setBundle(initialBundle);
      setFallbackUsed(initialFallbackUsed);
      setResolveError(initialResolveError);
      setPlaybackError(null);
      setSwitchingStatus(null);
      setResolving(false);
      setVideoErrorCode(null);
      setProbeDiagnostics(null);
      setStartupDurationMs(null);
      setTimeToPlayingMs(null);
      setRetryCount(0);
      setFreshResolveCount(0);
      setApiStatus(initialBundle ? 200 : null);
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

      const targetPref = initialQualityParam ?? storedPrefs.preferredQuality;
      const { variant, savedUnavailable } = initialBundle
        ? resolveInitialVariantWithNotice(initialBundle.streams, targetPref)
        : { variant: null, savedUnavailable: false };

      setSelectedVariant(variant);
      setQualityNotice(
        savedUnavailable && targetPref && variant
          ? `${targetPref}p unavailable — playing ${variant.label}.`
          : null
      );
      setIsInitialLoading(Boolean(variant));
      setStreamStage(
        initialResolveError ? "error" : variant ? "url_assigned" : "error"
      );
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
    clearStartupTimers,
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

  // Fetch & parse WebVTT cues whenever selectedTrack, subOffsetMs, or manual retry changes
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
        setSubError(null);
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
  }, [selectedTrack, subOffsetMs, subRetryNonce]);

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

  /**
   * Re-resolves fresh stream URLs from the Admin-configured Primary provider ONLY,
   * preserving the exact currently selected quality (never auto-switching quality).
   */
  const reResolveMedia = useCallback(
    async (preserveManualSelection = true) => {
      if (resolvingRef.current) return;
      resolvingRef.current = true;
      clearStartupTimers();

      const seq = ++resolveSeqRef.current;
      hasPlaybackStartedRef.current = false;
      startupRetriesRef.current = 0;
      startupExtendedRef.current = false;
      startupStartedAtRef.current = Date.now();

      const intendedQuality = preserveManualSelection
        ? (selectedVariant?.quality ?? prefs.preferredQuality)
        : prefs.preferredQuality;

      setResolving(true);
      setStreamStage("resolving");
      setResolveError(null);
      setPlaybackError(null);
      setVideoErrorCode(null);
      setProbeDiagnostics(null);
      setSwitchingStatus("Refreshing stream URL from primary provider...");

      try {
        const qs = new URLSearchParams({
          subjectId: details.subjectId,
          detailPath,
          season: String(season),
          episode: String(episode),
        });
        const res = await fetch(`/api/media/resolve?${qs.toString()}`, {
          cache: "no-store",
        });
        setApiStatus(res.status);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const nextBundle = (await res.json()) as MediaResolutionBundle & {
          fallbackUsed?: boolean;
        };

        if (seq !== resolveSeqRef.current) return;

        setBundle(nextBundle);
        setFallbackUsed(Boolean(nextBundle.fallbackUsed));
        const { variant, savedUnavailable } = resolveInitialVariantWithNotice(
          nextBundle.streams,
          intendedQuality
        );
        setSelectedVariant(variant);
        setQualityNotice(
          savedUnavailable && intendedQuality && variant
            ? `${intendedQuality}p unavailable — playing ${variant.label}.`
            : null
        );
        if (!variant) {
          setSwitchingStatus(null);
          setStreamStage("error");
          setResolveError(
            "No playable stream variants were returned by the primary provider."
          );
        } else {
          setStreamStage("url_assigned");
          setIsInitialLoading(true);
        }
      } catch {
        if (seq !== resolveSeqRef.current) return;
        setSwitchingStatus(null);
        setStreamStage("error");
        setResolveError(
          "Unable to resolve stream from primary provider. Please retry."
        );
      } finally {
        resolvingRef.current = false;
        if (seq === resolveSeqRef.current) {
          setResolving(false);
        }
      }
    },
    [
      clearStartupTimers,
      detailPath,
      details.subjectId,
      episode,
      prefs.preferredQuality,
      season,
      selectedVariant?.quality,
    ]
  );

  /**
   * Explicit user quality switch ONLY. Saves user preference cleanly and locks intent.
   */
  const switchQuality = useCallback(
    (variant: PlaybackVariant) => {
      const el = videoElRef.current;
      const savedTime = el?.currentTime || currentTime;
      const wasPlaying = el ? !el.paused : isPlaying;

      clearStartupTimers();
      hasPlaybackStartedRef.current = false;
      playRequestedRef.current = wasPlaying;
      startupRetriesRef.current = 0;
      freshResolveRetriesRef.current = 0;
      startupExtendedRef.current = false;
      lastMediaProgressAtRef.current = Date.now();
      startupStartedAtRef.current = Date.now();

      if (el && savedTime > 0 && variant.url !== selectedVariant?.url) {
        pendingSeekRestoreRef.current = {
          time: savedTime,
          autoPlay: wasPlaying,
          targetUrl: variant.url,
        };
      }

      setPlaybackError(null);
      setResolveError(null);
      setVideoErrorCode(null);
      setProbeDiagnostics(null);
      setTimeToPlayingMs(null);
      setRetryCount(0);
      setQualityNotice(null);
      setSwitchingStatus(`Switching to ${variant.label}...`);
      setSelectedVariant(variant);
      setStreamStage("url_assigned");
      setActiveMenu("none");
      setIsInitialLoading(true);

      if (variant.quality) {
        setPrefs(saveUserPreferences({ preferredQuality: variant.quality }));
      }
      toast({
        title: `Quality switched to ${variant.label}`,
        description:
          variant.codec?.toLowerCase() === "hevc"
            ? "HEVC stream — choose an H.264 option if your browser cannot decode it"
            : undefined,
        tone: "info",
      });
    },
    [clearStartupTimers, currentTime, isPlaying, selectedVariant?.url, toast]
  );

  // Latest-state ref so HTML5 media & timer callbacks never capture stale closures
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
    resumePromptSec,
    streamStage,
    persistCurrentProgress,
    reResolveMedia,
    isSeries,
    startupGraceMs,
    clearStartupTimers,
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
    resumePromptSec,
    streamStage,
    persistCurrentProgress,
    reResolveMedia,
    isSeries,
    startupGraceMs,
    clearStartupTimers,
  };

  /**
   * Starts or resets the generous media-startup watchdog cleanly without interrupting
   * an active stream, and retries ONLY at the exact same quality once before failing.
   */
  const armStartupWatchdog = useCallback(() => {
    clearStartupTimers();
    const variant = latestRef.current.selectedVariant;
    if (
      !variant?.url ||
      hasPlaybackStartedRef.current ||
      latestRef.current.resumePromptSec !== null ||
      latestRef.current.streamStage === "error"
    ) {
      return;
    }

    const activeSeq = resolveSeqRef.current;
    const activeUrl = variant.url;
    const checkTimeout = () => {
      const el = videoElRef.current;
      // Do not mark stream timed out if metadata/canplay succeeded and player is simply paused awaiting user Play
      const readyAndIdlePaused =
        Boolean(el && el.readyState >= 3 && el.paused && !playRequestedRef.current);
      if (
        resolveSeqRef.current !== activeSeq ||
        hasPlaybackStartedRef.current ||
        readyAndIdlePaused ||
        latestRef.current.selectedVariant?.url !== activeUrl ||
        latestRef.current.resumePromptSec !== null
      ) {
        return;
      }

      // If bytes/metadata progressed recently, grant one extension gracefully
      const sinceProgress = Date.now() - lastMediaProgressAtRef.current;
      if (sinceProgress < MEDIA_PROGRESS_EXTENSION_MS && !startupExtendedRef.current) {
        startupExtendedRef.current = true;
        setSwitchingStatus("The stream is still loading. Please wait or retry.");
        startupWatchdogRef.current = setTimeout(
          checkTimeout,
          MEDIA_PROGRESS_EXTENSION_MS
        );
        return;
      }

      // Same-quality bounded retry (1 attempt with backoff), NEVER auto-switching quality or provider
      if (startupRetriesRef.current < MAX_STARTUP_RETRIES_PER_ATTEMPT) {
        startupRetriesRef.current += 1;
        setRetryCount(startupRetriesRef.current);
        setSwitchingStatus(
          `The stream is still loading (${variant.label}) — retrying same quality...`
        );
        retryTimerRef.current = setTimeout(() => {
          if (
            resolveSeqRef.current !== activeSeq ||
            hasPlaybackStartedRef.current ||
            latestRef.current.selectedVariant?.url !== activeUrl
          ) {
            return;
          }
          const el = videoElRef.current;
          if (!el) return;
          lastMediaProgressAtRef.current = Date.now();
          try {
            el.src = activeUrl;
            el.load();
            safePlayVideo(el);
          } catch {
            // Ignore stub load errors
          }
          startupWatchdogRef.current = setTimeout(
            checkTimeout,
            latestRef.current.startupGraceMs
          );
        }, STARTUP_RETRY_BACKOFF_MS);
        return;
      }

      // Genuine startup timeout exhausted
      setIsInitialLoading(false);
      setIsBuffering(false);
      setSwitchingStatus(null);
      setStreamStage("error");
      const activeProvider =
        latestRef.current.bundle?.provider ?? latestRef.current.details.provider;
      setPlaybackError(
        `The stream is still loading or timed out from ${activeProvider} at ${variant.label}. Check your connection and press Retry, or pick another quality manually.`
      );
    };

    startupWatchdogRef.current = setTimeout(
      checkTimeout,
      latestRef.current.startupGraceMs
    );
  }, [clearStartupTimers]);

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
        dur > 0
          ? Math.min(Math.max(0, pending.time), Math.max(0, dur - 0.25))
          : pending.time;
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
      lastMediaProgressAtRef.current = Date.now();
      setStreamStage("loading_metadata");
      setIsInitialLoading(true);
    };

    const onLoadedMetadata = () => {
      lastMediaProgressAtRef.current = Date.now();
      syncDurationAndDimensions();
      el.playbackRate = latestRef.current.playbackSpeed;
      applyPendingRestoreIfReady();
      if (!hasPlaybackStartedRef.current) {
        setStreamStage("buffering");
      }
    };

    const onDurationChange = () => {
      syncDurationAndDimensions();
    };

    const onLoadedData = () => {
      lastMediaProgressAtRef.current = Date.now();
      syncDurationAndDimensions();
      applyPendingRestoreIfReady();
      if (!hasPlaybackStartedRef.current) {
        setStreamStage("buffering");
      }
    };

    const onCanPlay = () => {
      lastMediaProgressAtRef.current = Date.now();
      syncDurationAndDimensions();
      setIsBuffering(false);
      setStartupDurationMs(Date.now() - startupStartedAtRef.current);
      // Disarm idle watchdog once media reaches canplay while paused awaiting user Play click
      if (!hasPlaybackStartedRef.current) {
        setIsInitialLoading(false);
        setSwitchingStatus(null);
        if (el.paused && !playRequestedRef.current) {
          latestRef.current.clearStartupTimers();
          setStreamStage("source_ready");
        }
      }
      applyPendingRestoreIfReady();
    };

    const onResize = () => {
      syncDurationAndDimensions();
    };

    const onProgress = () => {
      lastMediaProgressAtRef.current = Date.now();
      setBufferedTime(readBufferedAhead(el));
    };

    const onPlay = () => {
      playRequestedRef.current = true;
      setPlaybackError(null);
      setIsEnded(false);
    };

    const onPlaying = () => {
      hasPlaybackStartedRef.current = true;
      playRequestedRef.current = true;
      latestRef.current.clearStartupTimers();
      syncDurationAndDimensions();
      setTimeToPlayingMs(Date.now() - startupStartedAtRef.current);
      setStreamStage("playing");
      setIsPlaying(true);
      setIsBuffering(false);
      setIsSeeking(false);
      setIsInitialLoading(false);
      setPlaybackError(null);
      setVideoErrorCode(null);
      setSwitchingStatus(null);
    };

    const onPause = () => {
      playRequestedRef.current = false;
      setIsPlaying(false);
      setIsBuffering(false);
      if (hasPlaybackStartedRef.current) {
        setStreamStage("paused");
      }
      latestRef.current.persistCurrentProgress();
    };

    const onWaiting = () => {
      setIsBuffering(true);
      setStreamStage((prev) => (prev === "error" ? prev : "buffering"));
    };

    const onStalled = () => {
      setStreamStage((prev) =>
        prev === "playing" || prev === "buffering" || prev === "loading_metadata"
          ? "buffering"
          : prev
      );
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
      lastMediaProgressAtRef.current = Date.now();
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
      latestRef.current.clearStartupTimers();
      setStreamStage("ended");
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

      latestRef.current.clearStartupTimers();
      setIsBuffering(false);
      setIsInitialLoading(false);
      setIsSeeking(false);
      setIsPlaying(false);

      const code = el.error?.code;
      setVideoErrorCode(typeof code === "number" ? code : null);
      const isFormatUnsupported = code === 4;
      const activeSeq = resolveSeqRef.current;
      const activeUrl = currentVariant.url;
      const resumeAt = el.currentTime || latestRef.current.currentTime;
      const activeProvider =
        latestRef.current.bundle?.provider ?? latestRef.current.details.provider;

      const scheduleSameQualityRetry = (statusMessage: string) => {
        startupRetriesRef.current += 1;
        setRetryCount(startupRetriesRef.current);
        setStreamStage("buffering");
        setIsInitialLoading(true);
        setPlaybackError(null);
        setSwitchingStatus(statusMessage);

        retryTimerRef.current = setTimeout(() => {
          if (
            resolveSeqRef.current !== activeSeq ||
            latestRef.current.selectedVariant?.url !== activeUrl
          ) {
            return;
          }
          if (resumeAt > 0) {
            pendingSeekRestoreRef.current = {
              time: resumeAt,
              autoPlay: true,
              targetUrl: activeUrl,
            };
          }
          lastMediaProgressAtRef.current = Date.now();
          try {
            el.src = activeUrl;
            el.load();
            safePlayVideo(el);
          } catch {
            // Ignore in test stubs
          }
        }, STARTUP_RETRY_BACKOFF_MS);
      };

      // Non-code-4 errors retry same quality once with backoff
      if (
        !isFormatUnsupported &&
        startupRetriesRef.current < MAX_STARTUP_RETRIES_PER_ATTEMPT
      ) {
        scheduleSameQualityRetry(
          `Connection interrupted at ${currentVariant.label} — retrying same quality...`
        );
        return;
      }

      setSwitchingStatus(null);
      setStreamStage("error");
      setPlaybackError(
        classifyPlaybackErrorMessage({
          provider: activeProvider,
          qualityLabel: currentVariant.label,
          codec: currentVariant.codec,
          videoErrorCode: code,
        })
      );

      // Probe allowlisted upstream media headers asynchronously (1-byte Range) to diagnose
      // whether failure is expired signed URL (401/403/410 -> auto-refresh once), 502/timeout, or codec.
      if (
        typeof fetch === "function" &&
        currentVariant.codec?.toLowerCase() !== "hevc"
      ) {
        void fetch("/api/media/probe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: activeUrl }),
        })
          .then(async (res) => {
            if (!res.ok) return null;
            const json = (await res.json()) as Partial<MediaProbeDiagnostics>;
            if (typeof json?.ok !== "boolean" || !("statusCode" in json)) {
              return null;
            }
            return json as MediaProbeDiagnostics;
          })
          .then((probe) => {
            if (
              !probe ||
              resolveSeqRef.current !== activeSeq ||
              latestRef.current.selectedVariant?.url !== activeUrl
            ) {
              return;
            }
            setProbeDiagnostics(probe);

            // Expired signed URL: refresh once from configured Primary at exact same quality
            if (
              probe.expiredLikely &&
              freshResolveRetriesRef.current < MAX_FRESH_RESOLVE_RETRIES
            ) {
              freshResolveRetriesRef.current += 1;
              setFreshResolveCount(freshResolveRetriesRef.current);
              void latestRef.current.reResolveMedia(true);
              return;
            }

            // Transient upstream proxy 5xx/429/network error (Chrome reports these as code=4):
            // permit one bounded retry at the exact same quality before terminal error.
            const retryableHttp =
              probe.statusCode === null ||
              probe.statusCode >= 500 ||
              probe.statusCode === 429;
            if (
              !probe.ok &&
              retryableHttp &&
              startupRetriesRef.current < MAX_STARTUP_RETRIES_PER_ATTEMPT
            ) {
              scheduleSameQualityRetry(
                `Upstream media host interrupted at ${currentVariant.label} — retrying same quality...`
              );
              return;
            }

            setPlaybackError(
              classifyPlaybackErrorMessage({
                provider: activeProvider,
                qualityLabel: currentVariant.label,
                codec: currentVariant.codec,
                videoErrorCode: code,
                probe,
              })
            );
          })
          .catch(() => {
            // Ignore probe errors
          });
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
    el.addEventListener("stalled", onStalled);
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
      latestRef.current.clearStartupTimers();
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
      el.removeEventListener("stalled", onStalled);
      el.removeEventListener("seeking", onSeeking);
      el.removeEventListener("seeked", onSeeked);
      el.removeEventListener("timeupdate", onTimeUpdate);
      el.removeEventListener("volumechange", onVolumeChange);
      el.removeEventListener("ratechange", onRateChange);
      el.removeEventListener("ended", onEnded);
      el.removeEventListener("error", onError);
    };
  }, []);

  // Update <video> src whenever selectedVariant changes and arm startup watchdog
  useEffect(() => {
    const el = videoElRef.current;
    if (!el) return;

    if (!selectedVariant?.url) {
      clearStartupTimers();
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
    setStreamStage("url_assigned");
    lastMediaProgressAtRef.current = Date.now();
    startupStartedAtRef.current = Date.now();
    startupExtendedRef.current = false;

    if (el.getAttribute("src") !== selectedVariant.url) {
      el.src = selectedVariant.url;
      try {
        el.load();
      } catch {
        // Ignore in test environments
      }
    }

    armStartupWatchdog();
  }, [selectedVariant, armStartupWatchdog, clearStartupTimers]);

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

  // Dismiss open player menu when clicking/tapping outside the player menu trigger/panel
  useEffect(() => {
    if (activeMenu === "none") return;
    const onOutsidePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-player-menu-root='true']")) return;
      setActiveMenu("none");
    };
    document.addEventListener("pointerdown", onOutsidePointerDown);
    return () => {
      document.removeEventListener("pointerdown", onOutsidePointerDown);
    };
  }, [activeMenu]);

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
      clearStartupTimers();
    };
  }, [clearStartupTimers]);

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
    setPlaybackError(null);
    if (el.paused) {
      playRequestedRef.current = true;
      lastMediaProgressAtRef.current = Date.now();
      armStartupWatchdog();
      safePlayVideo(el);
    } else {
      playRequestedRef.current = false;
      el.pause();
    }
    scheduleAutoHide();
  }, [armStartupWatchdog, selectedVariant, scheduleAutoHide]);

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

  // Keyboard Shortcuts (ignored inside form inputs)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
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
    if (el) {
      try {
        el.currentTime = resumePromptSec;
      } catch {
        // Defer seek restore if metadata hasn't finished loading yet
        if (selectedVariant?.url) {
          pendingSeekRestoreRef.current = {
            time: resumePromptSec,
            autoPlay: true,
            targetUrl: selectedVariant.url,
          };
        }
      }
    }
    setCurrentTime(resumePromptSec);
    setResumePromptSec(null);
    playRequestedRef.current = true;
    lastMediaProgressAtRef.current = Date.now();
    armStartupWatchdog();
    safePlayVideo(el);
  }, [armStartupWatchdog, resumePromptSec, selectedVariant?.url]);

  const startOverPlayback = useCallback(() => {
    const el = videoElRef.current;
    if (el) {
      try {
        el.currentTime = 0;
      } catch {
        // Ignore
      }
    }
    setCurrentTime(0);
    resetPlaybackProgress(details.provider, details.subjectId, season, episode);
    setResumePromptSec(null);
    playRequestedRef.current = true;
    lastMediaProgressAtRef.current = Date.now();
    armStartupWatchdog();
    safePlayVideo(el);
  }, [armStartupWatchdog, details.provider, details.subjectId, season, episode]);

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

  const selectSubtitleTrack = useCallback((track: SubtitleTrack | null) => {
    setSelectedTrack(track);
    setSubError(null);
    setPrefs(
      saveUserPreferences({
        subtitleLanguage: track ? track.languageCode : null,
      })
    );
    setActiveMenu("none");
  }, []);

  const retrySubtitles = useCallback(() => {
    if (!selectedTrack) return;
    setSubError(null);
    setSubRetryNonce((n) => n + 1);
  }, [selectedTrack]);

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

  const loadingStageLabel = useMemo(() => {
    if (switchingStatus) return switchingStatus;
    if (resolving || streamStage === "resolving") return "Resolving Source...";
    if (streamStage === "source_ready") return "Source Ready";
    if (streamStage === "url_assigned" || streamStage === "loading_metadata") {
      return "Loading Media...";
    }
    if (isBuffering || streamStage === "buffering" || isInitialLoading) {
      return "Buffering...";
    }
    return "Loading...";
  }, [isBuffering, isInitialLoading, resolving, streamStage, switchingStatus]);

  const diagnostics: PlaybackDiagnosticsSnapshot = useMemo(
    () => ({
      provider: bundle?.provider ?? details.provider,
      endpointLabel: redactClientEndpoint(selectedVariant?.url),
      apiStatus,
      sourceCount: bundle?.streams.length ?? 0,
      availableQualities: (bundle?.streams ?? []).map((s) => s.label),
      selectedQuality: selectedVariant?.label ?? null,
      format: selectedVariant?.format ?? null,
      codec: selectedVariant?.codec ?? null,
      phase: streamStage,
      videoErrorCode,
      probe: probeDiagnostics,
      startupDurationMs,
      timeToPlayingMs,
      retryCount,
      freshUrlRetries: freshResolveCount,
      fallbackDecision: fallbackUsed
        ? "secondary_fallback"
        : "primary_only_enforced",
    }),
    [
      apiStatus,
      bundle?.provider,
      bundle?.streams,
      details.provider,
      fallbackUsed,
      freshResolveCount,
      probeDiagnostics,
      retryCount,
      selectedVariant?.codec,
      selectedVariant?.format,
      selectedVariant?.label,
      selectedVariant?.url,
      startupDurationMs,
      streamStage,
      timeToPlayingMs,
      videoErrorCode,
    ]
  );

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
    qualityNotice,
    streamStage,
    loadingStageLabel,
    diagnostics,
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
    retrySubtitles,
    updateSubtitleStyle,
    updateAutoplayNext,
  };
}
