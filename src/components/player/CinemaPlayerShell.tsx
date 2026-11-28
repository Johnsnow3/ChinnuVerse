"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import videojs from "video.js";
import type Player from "video.js/dist/types/player";
import "video.js/dist/video-js.css";
import {
  AlertTriangle,
  ArrowLeft,
  ChevronRight,
  Download,
  Gauge,
  Keyboard,
  Loader2,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Settings,
  Subtitles,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button, buttonVariants } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { PlayerHelpModal } from "@/components/player/PlayerHelpModal";
import { PlayerSeriesDrawer } from "@/components/player/PlayerSeriesDrawer";
import { DownloadManagerModal } from "@/components/downloads/DownloadManagerModal";
import {
  COMPLETION_THRESHOLD,
  getAdjacentEpisodes,
  getPlaybackProgress,
  getUserPreferences,
  pickBestInitialVariant,
  resetPlaybackProgress,
  savePlaybackProgress,
  saveUserPreferences,
  type SubtitleFontSize,
} from "@/lib/playback/progress-store";
import { getActiveCueText, parseVttCues, type VttCue } from "@/lib/subtitles/vtt-cue-parser";
import { cn } from "@/lib/utils";
import type {
  MediaResolutionBundle,
  PlaybackVariant,
  SubtitleTrack,
  TitleDetails,
} from "@/types/media";

const PLAYBACK_SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${m}:${String(s).padStart(2, "0")}`;
}

function safePlay(el: HTMLVideoElement | null): void {
  if (!el) return;
  try {
    const maybePromise = el.play();
    if (maybePromise && typeof maybePromise.catch === "function") {
      maybePromise.catch(() => {});
    }
  } catch {
    // Ignore autoplay restrictions or test stubs
  }
}

function resolveMimeType(variant: PlaybackVariant): string {
  const fmt = variant.format.toLowerCase();
  if (fmt.includes("hls") || variant.url.includes(".m3u8")) {
    return "application/x-mpegURL";
  }
  if (fmt.includes("dash") || variant.url.includes(".mpd")) {
    return "application/dash+xml";
  }
  return "video/mp4";
}

export interface CinemaPlayerShellProps {
  details: TitleDetails;
  initialBundle: MediaResolutionBundle | null;
  initialFallbackUsed?: boolean;
  season: number;
  episode: number;
  initialQualityParam?: number | null;
  initialResolveError?: string | null;
}

export function CinemaPlayerShell({
  details,
  initialBundle,
  initialFallbackUsed = false,
  season,
  episode,
  initialQualityParam = null,
  initialResolveError = null,
}: CinemaPlayerShellProps) {
  const router = useRouter();
  const { toast } = useToast();

  const containerRef = useRef<HTMLDivElement>(null);
  const videoElRef = useRef<HTMLVideoElement>(null);
  const vjsRef = useRef<Player | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSavedSecRef = useRef<number>(0);
  const didHydratePrefsRef = useRef(false);

  // Media bundle & variant state
  const [bundle, setBundle] = useState<MediaResolutionBundle | null>(initialBundle);
  const [resolving, setResolving] = useState(false);
  const [resolveError, setResolveError] = useState<string | null>(initialResolveError);
  const [fallbackUsed, setFallbackUsed] = useState(initialFallbackUsed);

  const [prefs, setPrefs] = useState(() => ({
    preferredQuality: 720 as number | null,
    subtitleLanguage: null as string | null,
    subtitleFontSize: "md" as SubtitleFontSize,
    subtitleBgOpacity: 0.75,
    autoplayNext: false,
    playbackSpeed: 1,
  }));
  const [selectedVariant, setSelectedVariant] = useState<PlaybackVariant | null>(() => {
    if (!initialBundle) return null;
    return pickBestInitialVariant(
      initialBundle.streams,
      initialQualityParam ?? 720
    );
  });

  // Playback runtime state
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [isEnded, setIsEnded] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedTime, setBufferedTime] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(() => prefs.playbackSpeed);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [pipSupported, setPipSupported] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);

  // Overlays / Menus
  const [activeMenu, setActiveMenu] = useState<
    "none" | "quality" | "subtitles" | "speed"
  >("none");
  const [helpOpen, setHelpOpen] = useState(false);
  const [downloadOpen, setDownloadOpen] = useState(false);

  // Resume prompt state
  const [resumePromptSec, setResumePromptSec] = useState<number | null>(null);

  // Subtitles state
  const [selectedTrack, setSelectedTrack] = useState<SubtitleTrack | null>(null);
  const [subCues, setSubCues] = useState<VttCue[]>([]);
  const [subError, setSubError] = useState<string | null>(null);
  const [subLoading, setSubLoading] = useState(false);
  const [subOffsetMs, setSubOffsetMs] = useState(0);

  // Autoplay-next countdown (only when enabled by user)
  const [autoplayCountdown, setAutoplayCountdown] = useState<number | null>(null);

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

  // Hydrate preferences & check PiP support / saved progress on mount
  useEffect(() => {
    if (!didHydratePrefsRef.current) {
      didHydratePrefsRef.current = true;
      const storedPrefs = getUserPreferences();
      setPrefs(storedPrefs);
      setPlaybackSpeed(storedPrefs.playbackSpeed);
      if (initialBundle && !initialQualityParam && storedPrefs.preferredQuality) {
        setSelectedVariant((prev) =>
          prev ?? pickBestInitialVariant(initialBundle.streams, storedPrefs.preferredQuality)
        );
      }
    }
    setPipSupported(
      typeof document !== "undefined" && Boolean(document.pictureInPictureEnabled)
    );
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
    setIsEnded(false);
    setAutoplayCountdown(null);
    lastSavedSecRef.current = 0;
  }, [details.provider, details.subjectId, season, episode, initialBundle, initialQualityParam]);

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
        const parsed = parseVttCues(vttText);
        setSubCues(parsed);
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

  // Initialize Video.js 8 engine + HTML5 media listeners
  useEffect(() => {
    const el = videoElRef.current;
    if (!el) return;

    let player: Player | null = null;
    try {
      player = videojs(el, {
        controls: false,
        preload: "metadata",
        fluid: false,
        responsive: false,
        playsinline: true,
      });
      vjsRef.current = player;
    } catch {
      // Fallback to native HTML5 video element directly if Video.js cannot mount in test env
      vjsRef.current = null;
    }

    const onPlay = () => {
      setIsPlaying(true);
      setIsEnded(false);
      setPlaybackError(null);
    };
    const onPause = () => {
      setIsPlaying(false);
      persistCurrentProgress();
    };
    const onWaiting = () => setIsBuffering(true);
    const onPlaying = () => {
      setIsBuffering(false);
      setPlaybackError(null);
    };
    const onTimeUpdate = () => {
      const ct = el.currentTime || 0;
      const dur = el.duration || 0;
      setCurrentTime(ct);
      if (Number.isFinite(dur) && dur > 0) setDuration(dur);
      if (el.buffered && el.buffered.length > 0) {
        setBufferedTime(el.buffered.end(el.buffered.length - 1));
      }
      if (Math.abs(ct - lastSavedSecRef.current) >= 15) {
        persistCurrentProgress(ct, dur);
      }
    };
    const onLoadedMetadata = () => {
      if (Number.isFinite(el.duration)) setDuration(el.duration);
      el.playbackRate = playbackSpeed;
    };
    const onVolumeChange = () => {
      setVolume(el.volume);
      setMuted(el.muted);
    };
    const onEnded = () => {
      setIsPlaying(false);
      setIsEnded(true);
      persistCurrentProgress(el.duration || duration, el.duration || duration);
      if (isSeries && adjacent.next && prefs.autoplayNext) {
        setAutoplayCountdown(5);
      }
    };
    const onError = () => {
      setIsBuffering(false);
      setIsPlaying(false);
      const code = el.error?.code;
      if (code === 4) {
        setPlaybackError(
          selectedVariant?.codec?.toLowerCase() === "hevc"
            ? "This 360p stream uses HEVC encoding, which is unsupported on this browser. Switch to an H.264 quality (480p/720p/1080p)."
            : "Media format or source URL is unsupported or expired."
        );
      } else {
        setPlaybackError(
          "Stream playback encountered an error. Retry, switch quality, or re-resolve from fallback."
        );
      }
    };

    el.addEventListener("play", onPlay);
    el.addEventListener("pause", onPause);
    el.addEventListener("waiting", onWaiting);
    el.addEventListener("playing", onPlaying);
    el.addEventListener("timeupdate", onTimeUpdate);
    el.addEventListener("loadedmetadata", onLoadedMetadata);
    el.addEventListener("volumechange", onVolumeChange);
    el.addEventListener("ended", onEnded);
    el.addEventListener("error", onError);

    const onPageHide = () => persistCurrentProgress();
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("beforeunload", onPageHide);

    return () => {
      persistCurrentProgress();
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("beforeunload", onPageHide);
      el.removeEventListener("play", onPlay);
      el.removeEventListener("pause", onPause);
      el.removeEventListener("waiting", onWaiting);
      el.removeEventListener("playing", onPlaying);
      el.removeEventListener("timeupdate", onTimeUpdate);
      el.removeEventListener("loadedmetadata", onLoadedMetadata);
      el.removeEventListener("volumechange", onVolumeChange);
      el.removeEventListener("ended", onEnded);
      el.removeEventListener("error", onError);
      if (player && !player.isDisposed()) {
        player.dispose();
      }
      vjsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load chosen source variant into Video.js / <video>
  useEffect(() => {
    const el = videoElRef.current;
    if (!el || !selectedVariant) return;

    setPlaybackError(null);
    const mime = resolveMimeType(selectedVariant);
    if (vjsRef.current && !vjsRef.current.isDisposed()) {
      vjsRef.current.src({ src: selectedVariant.url, type: mime });
    } else {
      el.src = selectedVariant.url;
    }
  }, [selectedVariant]);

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
  }, [autoplayCountdown, adjacent.next, detailPath, details.provider, details.subjectId, router]);

  // Auto-hide controls while playing
  const scheduleAutoHide = useCallback(() => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    setControlsVisible(true);
    if (isPlaying && activeMenu === "none") {
      hideTimerRef.current = setTimeout(() => {
        setControlsVisible(false);
      }, 3200);
    }
  }, [isPlaying, activeMenu]);

  useEffect(() => {
    scheduleAutoHide();
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, [isPlaying, activeMenu, scheduleAutoHide]);

  // Fullscreen state listener
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const togglePlay = useCallback(() => {
    const el = videoElRef.current;
    if (!el || !selectedVariant) return;
    setResumePromptSec(null);
    if (el.paused) {
      safePlay(el);
    } else {
      el.pause();
    }
  }, [selectedVariant]);

  const seekBy = useCallback((deltaSec: number) => {
    const el = videoElRef.current;
    if (!el) return;
    const dur = Number.isFinite(el.duration) ? el.duration : duration;
    const next = Math.min(dur || Infinity, Math.max(0, (el.currentTime || 0) + deltaSec));
    el.currentTime = next;
    setCurrentTime(next);
  }, [duration]);

  const toggleMute = useCallback(() => {
    const el = videoElRef.current;
    if (!el) return;
    el.muted = !el.muted;
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const container = containerRef.current;
    if (!container) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (container.requestFullscreen) {
        await container.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen denial
    }
  }, []);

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

  // Global Keyboard Shortcuts (ignoring text inputs)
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
        const el = videoElRef.current;
        if (el) el.volume = Math.min(1, (el.volume || 0) + 0.1);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        const el = videoElRef.current;
        if (el) el.volume = Math.max(0, (el.volume || 0) - 0.1);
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
        setActiveMenu("none");
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    bundle,
    prefs.subtitleLanguage,
    seekBy,
    selectedTrack,
    toast,
    toggleFullscreen,
    toggleMute,
    togglePlay,
  ]);

  const switchQuality = (variant: PlaybackVariant) => {
    const el = videoElRef.current;
    const savedTime = el?.currentTime || currentTime;
    const wasPlaying = el ? !el.paused : isPlaying;

    setSelectedVariant(variant);
    setActiveMenu("none");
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

    if (el && savedTime > 0) {
      const restore = () => {
        el.currentTime = savedTime;
        if (wasPlaying) safePlay(el);
        el.removeEventListener("loadedmetadata", restore);
      };
      el.addEventListener("loadedmetadata", restore);
    }
  };

  const reResolveMedia = async (forceFallbackProvider = false) => {
    setResolving(true);
    setResolveError(null);
    setPlaybackError(null);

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
      setBundle(nextBundle);
      setFallbackUsed(Boolean(nextBundle.fallbackUsed || forceFallbackProvider));
      const picked = pickBestInitialVariant(
        nextBundle.streams,
        prefs.preferredQuality
      );
      setSelectedVariant(picked);
      if (!picked) {
        setResolveError("No playable stream variants were returned for this title.");
      }
    } catch {
      setResolveError("Unable to resolve playback stream. Please try again.");
    } finally {
      setResolving(false);
    }
  };

  const streams = bundle?.streams ?? [];
  const captions = bundle?.captions ?? [];
  const alternateH264 = streams.find(
    (s) =>
      s.id !== selectedVariant?.id &&
      (!s.codec || s.codec.toLowerCase() !== "hevc")
  );

  const subFontClass: Record<SubtitleFontSize, string> = {
    sm: "text-xs sm:text-sm",
    md: "text-sm sm:text-base",
    lg: "text-base sm:text-xl",
  };

  return (
    <div className="mx-auto max-w-[1320px] space-y-6 px-4 py-6 md:px-8 md:py-8">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href={detailHref}
            className={buttonVariants({ variant: "secondary", size: "sm" })}
          >
            <ArrowLeft className="h-4 w-4" />
            Details
          </Link>
          <div className="min-w-0">
            <h1 className="truncate text-lg font-bold text-warm-white sm:text-2xl">
              {details.title}
              {isSeries ? ` · S${season} E${episode}` : ""}
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
              <Badge variant="outline">
                Source: {bundle?.provider || details.provider}
              </Badge>
              {fallbackUsed && <Badge variant="gold">Fallback Active</Badge>}
              {selectedVariant && (
                <Badge variant="neutral">{selectedVariant.label}</Badge>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setHelpOpen(true)}
            aria-label="Open keyboard shortcuts help"
          >
            <Keyboard className="h-4 w-4" />
            <span className="hidden sm:inline">Shortcuts</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setDownloadOpen(true)}
            aria-label="Open downloads"
          >
            <Download className="h-4 w-4 text-gold" />
            <span className="hidden sm:inline">
              {bundle && bundle.downloads.length > 0
                ? `Downloads (${bundle.downloads.length})`
                : "Downloads"}
            </span>
          </Button>
        </div>
      </div>

      {/* 16:9 Cinema Player Surface */}
      <div
        ref={containerRef}
        onMouseMove={scheduleAutoHide}
        onTouchStart={scheduleAutoHide}
        className="relative aspect-video w-full overflow-hidden rounded-2xl border border-border bg-black shadow-2xl select-none"
      >
        <video
          ref={videoElRef}
          poster={details.backdropUrl || details.posterUrl}
          playsInline
          crossOrigin="anonymous"
          onClick={togglePlay}
          className="video-js h-full w-full object-contain"
        />

        {/* Custom Styled Subtitle Overlay (consistent across browsers & fullscreen) */}
        {selectedTrack && activeSubtitleText && (
          <div
            aria-live="off"
            className="pointer-events-none absolute inset-x-4 bottom-20 z-20 flex justify-center text-center sm:bottom-24"
          >
            <span
              style={{
                backgroundColor: `rgba(11, 11, 13, ${prefs.subtitleBgOpacity})`,
              }}
              className={cn(
                "whitespace-pre-line rounded-lg px-3.5 py-1.5 font-medium leading-snug text-warm-white shadow-lg",
                subFontClass[prefs.subtitleFontSize]
              )}
            >
              {activeSubtitleText}
            </span>
          </div>
        )}

        {/* Resolving / Buffering Spinner */}
        {(resolving || isBuffering) && !playbackError && !resolveError && (
          <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-midnight/45">
            <Loader2 className="h-10 w-10 animate-spin text-cinema-red" />
            <span className="text-xs font-medium tracking-wider text-warm-white uppercase">
              {resolving ? "Resolving authorized stream..." : "Buffering..."}
            </span>
          </div>
        )}

        {/* Resume vs Start Over Prompt */}
        {resumePromptSec !== null && !isPlaying && !playbackError && !resolveError && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-midnight/80 p-4 backdrop-blur-sm">
            <div className="w-full max-w-sm rounded-2xl border border-border-strong bg-charcoal p-6 text-center space-y-4 shadow-2xl">
              <p className="text-xs font-semibold uppercase tracking-wider text-gold">
                Continue Watching
              </p>
              <h2 className="text-lg font-bold text-warm-white">
                Resume at {formatClock(resumePromptSec)}?
              </h2>
              <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
                <Button
                  variant="primary"
                  onClick={() => {
                    const el = videoElRef.current;
                    if (el) el.currentTime = resumePromptSec;
                    setResumePromptSec(null);
                    safePlay(el);
                  }}
                >
                  <Play className="h-4 w-4 fill-current" />
                  Resume
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => {
                    const el = videoElRef.current;
                    if (el) el.currentTime = 0;
                    resetPlaybackProgress(
                      details.provider,
                      details.subjectId,
                      season,
                      episode
                    );
                    setResumePromptSec(null);
                    safePlay(el);
                  }}
                >
                  Start Over
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Completed Overlay */}
        {isEnded && !playbackError && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-midnight/85 p-4 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-2xl border border-border-strong bg-charcoal p-6 text-center space-y-4 shadow-2xl">
              <p className="text-xs font-semibold uppercase tracking-wider text-success">
                Playback Completed
              </p>
              {isSeries && adjacent.next ? (
                <>
                  <h2 className="text-xl font-bold text-warm-white">
                    Up Next: Season {adjacent.next.season} · Episode{" "}
                    {adjacent.next.episode}
                  </h2>
                  {autoplayCountdown !== null && (
                    <p className="text-sm text-gold">
                      Starting in {autoplayCountdown}s...
                    </p>
                  )}
                  <div className="flex flex-wrap justify-center gap-2.5">
                    <Link
                      href={`/watch/${encodeURIComponent(
                        details.provider
                      )}/${encodeURIComponent(
                        details.subjectId
                      )}?detailPath=${encodeURIComponent(
                        detailPath
                      )}&season=${adjacent.next.season}&episode=${adjacent.next.episode}`}
                      className={buttonVariants({ variant: "primary" })}
                    >
                      Play Next Episode
                      <ChevronRight className="h-4 w-4" />
                    </Link>
                    {autoplayCountdown !== null && (
                      <Button
                        variant="secondary"
                        onClick={() => setAutoplayCountdown(null)}
                      >
                        Cancel Autoplay
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      onClick={() => {
                        const el = videoElRef.current;
                        if (el) {
                          el.currentTime = 0;
                          safePlay(el);
                        }
                        setIsEnded(false);
                      }}
                    >
                      Replay
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  <h2 className="text-xl font-bold text-warm-white">
                    Finished {details.title}
                  </h2>
                  <div className="flex flex-wrap justify-center gap-2.5">
                    <Button
                      variant="primary"
                      onClick={() => {
                        const el = videoElRef.current;
                        if (el) {
                          el.currentTime = 0;
                          safePlay(el);
                        }
                        setIsEnded(false);
                      }}
                    >
                      <RotateCcw className="h-4 w-4" />
                      Replay
                    </Button>
                    <Link
                      href={detailHref}
                      className={buttonVariants({ variant: "secondary" })}
                    >
                      Back to Details
                    </Link>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* Source / Playback Error Overlay */}
        {(resolveError || playbackError || (!resolving && !selectedVariant)) && (
          <div
            role="alert"
            className="absolute inset-0 z-30 flex items-center justify-center bg-midnight/90 p-4 backdrop-blur-md"
          >
            <div className="w-full max-w-md rounded-2xl border border-error/40 bg-charcoal p-6 text-center space-y-4 shadow-2xl">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-error/15 text-error">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <h2 className="text-lg font-bold text-warm-white">
                Playback Unavailable
              </h2>
              <p className="text-sm text-muted">
                {playbackError ||
                  resolveError ||
                  "No playable stream variants were found for this item."}
              </p>
              <div className="flex flex-wrap justify-center gap-2.5 pt-1">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => void reResolveMedia(false)}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Retry
                </Button>
                {alternateH264 && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => switchQuality(alternateH264)}
                  >
                    Switch to {alternateH264.label}
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void reResolveMedia(true)}
                >
                  Try Fallback Provider
                </Button>
                <Link
                  href={detailHref}
                  className={buttonVariants({ variant: "ghost", size: "sm" })}
                >
                  Back to Details
                </Link>
              </div>
            </div>
          </div>
        )}

        {/* Controls Bar */}
        <div
          className={cn(
            "absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-midnight via-midnight/85 to-transparent px-3 pb-3 pt-10 transition-opacity duration-200 sm:px-5 sm:pb-4",
            controlsVisible || !isPlaying || activeMenu !== "none"
              ? "opacity-100"
              : "pointer-events-none opacity-0"
          )}
        >
          {/* Timeline Scrubber */}
          <div className="relative mb-2.5 flex items-center">
            <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-warm-white/20">
              <div
                aria-hidden="true"
                className="absolute inset-y-0 left-0 bg-warm-white/35"
                style={{
                  width: duration > 0 ? `${Math.min(100, (bufferedTime / duration) * 100)}%` : "0%",
                }}
              />
              <div
                aria-hidden="true"
                className="absolute inset-y-0 left-0 bg-cinema-red"
                style={{
                  width: duration > 0 ? `${Math.min(100, (currentTime / duration) * 100)}%` : "0%",
                }}
              />
            </div>
            <input
              type="range"
              min={0}
              max={duration || 100}
              step={1}
              value={Math.min(currentTime, duration || 100)}
              aria-label="Seek timeline"
              onChange={(e) => {
                const next = Number(e.target.value);
                if (videoElRef.current) videoElRef.current.currentTime = next;
                setCurrentTime(next);
              }}
              className="absolute inset-0 h-5 w-full cursor-pointer opacity-0"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Left Controls */}
            <div className="flex items-center gap-1.5 sm:gap-2.5">
              <button
                type="button"
                aria-label={isPlaying ? "Pause" : "Play"}
                onClick={togglePlay}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-cinema-red text-warm-white hover:bg-cinema-red-hover cursor-pointer"
              >
                {isPlaying ? (
                  <Pause className="h-4 w-4 fill-current" />
                ) : (
                  <Play className="h-4 w-4 fill-current ml-0.5" />
                )}
              </button>

              <button
                type="button"
                aria-label="Seek backward 10 seconds"
                onClick={() => seekBy(-10)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full text-warm-white hover:bg-warm-white/10 cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
              </button>

              <button
                type="button"
                aria-label="Seek forward 10 seconds"
                onClick={() => seekBy(10)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full text-warm-white hover:bg-warm-white/10 cursor-pointer"
              >
                <RotateCw className="h-4 w-4" />
              </button>

              {/* Volume */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label={muted || volume === 0 ? "Unmute" : "Mute"}
                  onClick={toggleMute}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full text-warm-white hover:bg-warm-white/10 cursor-pointer"
                >
                  {muted || volume === 0 ? (
                    <VolumeX className="h-4 w-4 text-error" />
                  ) : (
                    <Volume2 className="h-4 w-4" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={muted ? 0 : volume}
                  aria-label="Volume"
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (videoElRef.current) {
                      videoElRef.current.volume = v;
                      videoElRef.current.muted = v === 0;
                    }
                    setVolume(v);
                    setMuted(v === 0);
                  }}
                  className="hidden w-16 accent-cinema-red sm:block cursor-pointer"
                />
              </div>

              <span className="ml-1 text-xs font-medium text-warm-white/90 tabular-nums">
                {formatClock(currentTime)} / {formatClock(duration)}
              </span>
            </div>

            {/* Right Menus */}
            <div className="relative flex items-center gap-1 sm:gap-1.5">
              {subError && (
                <span className="hidden rounded-full bg-warning/20 px-2.5 py-0.5 text-[11px] text-gold md:inline">
                  {subError}
                </span>
              )}

              {/* Subtitles Button + Menu */}
              <div className="relative">
                <button
                  type="button"
                  aria-label="Subtitles menu"
                  aria-expanded={activeMenu === "subtitles"}
                  onClick={() =>
                    setActiveMenu((m) => (m === "subtitles" ? "none" : "subtitles"))
                  }
                  className={cn(
                    "inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors cursor-pointer",
                    selectedTrack
                      ? "bg-cinema-red/25 text-warm-white ring-1 ring-cinema-red"
                      : "text-warm-white/85 hover:bg-warm-white/10"
                  )}
                >
                  <Subtitles className="h-4 w-4" />
                  <span className="hidden sm:inline">
                    {subLoading
                      ? "Loading..."
                      : selectedTrack
                      ? selectedTrack.languageLabel
                      : "Subtitles"}
                  </span>
                </button>

                {activeMenu === "subtitles" && (
                  <div className="absolute bottom-12 right-0 z-40 w-72 rounded-xl border border-border-strong bg-charcoal/95 p-3 shadow-2xl backdrop-blur-md">
                    <div className="mb-2 flex items-center justify-between border-b border-border pb-2">
                      <span className="text-xs font-semibold text-warm-white">
                        Subtitles ({captions.length})
                      </span>
                      {subError && (
                        <span className="text-[11px] text-error">{subError}</span>
                      )}
                    </div>

                    <div className="max-h-40 space-y-1 overflow-y-auto pr-1">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTrack(null);
                          setPrefs(saveUserPreferences({ subtitleLanguage: null }));
                          setActiveMenu("none");
                        }}
                        className={cn(
                          "flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs cursor-pointer",
                          !selectedTrack
                            ? "bg-cinema-red text-warm-white"
                            : "text-muted hover:bg-charcoal-elevated hover:text-warm-white"
                        )}
                      >
                        Off
                      </button>

                      {captions.length === 0 ? (
                        <p className="px-2 py-2 text-xs text-muted">
                          No subtitle tracks returned for this title.
                        </p>
                      ) : (
                        captions.map((track) => (
                          <button
                            key={track.id}
                            type="button"
                            onClick={() => {
                              setSelectedTrack(track);
                              setPrefs(
                                saveUserPreferences({
                                  subtitleLanguage: track.languageCode,
                                })
                              );
                              setActiveMenu("none");
                            }}
                            className={cn(
                              "flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs cursor-pointer",
                              selectedTrack?.id === track.id
                                ? "bg-cinema-red text-warm-white"
                                : "text-warm-white/90 hover:bg-charcoal-elevated"
                            )}
                          >
                            <span>{track.languageLabel}</span>
                            <span className="text-[10px] uppercase opacity-75">
                              {track.languageCode}
                            </span>
                          </button>
                        ))
                      )}
                    </div>

                    {/* Caption Appearance & Sync Offset */}
                    <div className="mt-3 space-y-2.5 border-t border-border pt-2.5 text-[11px]">
                      <div className="flex items-center justify-between">
                        <span className="text-muted">Size</span>
                        <div className="flex gap-1">
                          {(["sm", "md", "lg"] as const).map((sz) => (
                            <button
                              key={sz}
                              type="button"
                              onClick={() =>
                                setPrefs(
                                  saveUserPreferences({ subtitleFontSize: sz })
                                )
                              }
                              className={cn(
                                "rounded px-2 py-0.5 uppercase cursor-pointer",
                                prefs.subtitleFontSize === sz
                                  ? "bg-cinema-red text-warm-white"
                                  : "bg-midnight text-muted"
                              )}
                            >
                              {sz}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center justify-between">
                        <span className="text-muted">Backdrop</span>
                        <div className="flex gap-1">
                          {[0, 0.5, 0.75, 0.95].map((op) => (
                            <button
                              key={op}
                              type="button"
                              onClick={() =>
                                setPrefs(
                                  saveUserPreferences({ subtitleBgOpacity: op })
                                )
                              }
                              className={cn(
                                "rounded px-1.5 py-0.5 cursor-pointer",
                                prefs.subtitleBgOpacity === op
                                  ? "bg-cinema-red text-warm-white"
                                  : "bg-midnight text-muted"
                              )}
                            >
                              {Math.round(op * 100)}%
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center justify-between">
                        <span className="text-muted">Sync Offset</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setSubOffsetMs((o) => Math.max(-10000, o - 500))
                            }
                            className="rounded bg-midnight px-2 py-0.5 text-warm-white cursor-pointer"
                          >
                            -0.5s
                          </button>
                          <span className="min-w-10 text-center tabular-nums text-warm-white">
                            {(subOffsetMs / 1000).toFixed(1)}s
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setSubOffsetMs((o) => Math.min(10000, o + 500))
                            }
                            className="rounded bg-midnight px-2 py-0.5 text-warm-white cursor-pointer"
                          >
                            +0.5s
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Speed Menu */}
              <div className="relative">
                <button
                  type="button"
                  aria-label="Playback speed"
                  aria-expanded={activeMenu === "speed"}
                  onClick={() =>
                    setActiveMenu((m) => (m === "speed" ? "none" : "speed"))
                  }
                  className="inline-flex h-9 items-center gap-1 rounded-full px-2.5 text-xs font-medium text-warm-white/90 hover:bg-warm-white/10 cursor-pointer"
                >
                  <Gauge className="h-4 w-4" />
                  <span>{playbackSpeed}x</span>
                </button>

                {activeMenu === "speed" && (
                  <div className="absolute bottom-12 right-0 z-40 w-32 rounded-xl border border-border-strong bg-charcoal/95 p-1.5 shadow-2xl">
                    {PLAYBACK_SPEEDS.map((sp) => (
                      <button
                        key={sp}
                        type="button"
                        onClick={() => {
                          if (videoElRef.current) videoElRef.current.playbackRate = sp;
                          setPlaybackSpeed(sp);
                          setPrefs(saveUserPreferences({ playbackSpeed: sp }));
                          setActiveMenu("none");
                        }}
                        className={cn(
                          "flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-xs cursor-pointer",
                          playbackSpeed === sp
                            ? "bg-cinema-red text-warm-white"
                            : "text-warm-white/90 hover:bg-charcoal-elevated"
                        )}
                      >
                        {sp}x
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Quality Menu (shows ONLY real available variants) */}
              <div className="relative">
                <button
                  type="button"
                  aria-label="Quality menu"
                  aria-expanded={activeMenu === "quality"}
                  onClick={() =>
                    setActiveMenu((m) => (m === "quality" ? "none" : "quality"))
                  }
                  className="inline-flex h-9 items-center gap-1 rounded-full px-2.5 text-xs font-medium text-warm-white/90 hover:bg-warm-white/10 cursor-pointer"
                >
                  <Settings className="h-4 w-4" />
                  <span>{selectedVariant?.label || "Quality"}</span>
                </button>

                {activeMenu === "quality" && (
                  <div className="absolute bottom-12 right-0 z-40 w-44 rounded-xl border border-border-strong bg-charcoal/95 p-1.5 shadow-2xl">
                    <div className="px-2.5 py-1 text-[11px] font-semibold text-muted-2 uppercase">
                      Available Qualities
                    </div>
                    {streams.length === 0 ? (
                      <p className="px-2.5 py-2 text-xs text-muted">
                        No variants available
                      </p>
                    ) : (
                      streams.map((v) => (
                        <button
                          key={v.id || v.label}
                          type="button"
                          onClick={() => switchQuality(v)}
                          className={cn(
                            "flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs cursor-pointer",
                            selectedVariant?.label === v.label
                              ? "bg-cinema-red text-warm-white"
                              : "text-warm-white/90 hover:bg-charcoal-elevated"
                          )}
                        >
                          <span>{v.label}</span>
                          {v.codec && (
                            <span className="text-[10px] uppercase opacity-75">
                              {v.codec}
                            </span>
                          )}
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              {pipSupported && (
                <button
                  type="button"
                  aria-label="Picture in Picture"
                  onClick={() => void togglePiP()}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full text-warm-white hover:bg-warm-white/10 cursor-pointer"
                >
                  <PictureInPicture2 className="h-4 w-4" />
                </button>
              )}

              <button
                type="button"
                aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
                onClick={() => void toggleFullscreen()}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full text-warm-white hover:bg-warm-white/10 cursor-pointer"
              >
                {isFullscreen ? (
                  <Minimize className="h-4 w-4" />
                ) : (
                  <Maximize className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Series Seasons & Episodes Controls (hidden for movies) */}
      {isSeries && details.seasons.length > 0 && (
        <PlayerSeriesDrawer
          provider={details.provider}
          subjectId={details.subjectId}
          detailPath={detailPath}
          seasons={details.seasons}
          currentSeason={season}
          currentEpisode={episode}
          autoplayNext={prefs.autoplayNext}
          onToggleAutoplayNext={(next) =>
            setPrefs(saveUserPreferences({ autoplayNext: next }))
          }
        />
      )}

      <PlayerHelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />

      <DownloadManagerModal
        open={downloadOpen}
        onClose={() => setDownloadOpen(false)}
        item={details}
        season={season}
        episode={episode}
        initialVariants={bundle?.downloads}
      />
    </div>
  );
}
