import type { PlaybackVariant } from "@/types/media";

export const PLAYBACK_SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;

export type VideoFitMode = "contain" | "cover";

export interface VideoDimensions {
  width: number;
  height: number;
}

/**
 * Formats seconds as `m:ss` or `h:mm:ss`. Never emits NaN or negative values.
 */
export function formatClock(seconds: number): string {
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

/**
 * Formats total duration, avoiding misleading `0:00` before metadata loads.
 */
export function formatDurationClock(durationSeconds: number): string {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return "--:--";
  }
  return formatClock(durationSeconds);
}

/**
 * Computes responsive aspect ratio & orientation metadata from loaded video dimensions.
 * Falls back to 16:9 when dimensions are unknown.
 */
export function computeAspectMetrics(dims: VideoDimensions | null): {
  ratio: number;
  isPortrait: boolean;
  aspectStyle: string;
} {
  if (!dims || dims.width <= 0 || dims.height <= 0) {
    return { ratio: 16 / 9, isPortrait: false, aspectStyle: "16 / 9" };
  }

  const rawRatio = dims.width / dims.height;
  const isPortrait = dims.height > dims.width;

  // Guard against malformed metadata ratios while faithfully preserving cinema ultrawide (e.g. 2.39:1) and portrait (9:16)
  const clamped = isPortrait
    ? Math.max(0.45, Math.min(0.95, rawRatio))
    : Math.max(1.2, Math.min(2.6, rawRatio));

  const w = Math.round(clamped * 1000);
  return {
    ratio: clamped,
    isPortrait,
    aspectStyle: `${w} / 1000`,
  };
}

/**
 * Computes buffered end position covering the current playback position,
 * falling back to the farthest buffered range when available.
 */
export function readBufferedAhead(video: HTMLVideoElement): number {
  const ranges = video.buffered;
  if (!ranges || ranges.length === 0) return 0;
  const ct = Number.isFinite(video.currentTime) ? video.currentTime : 0;

  for (let i = 0; i < ranges.length; i++) {
    const start = ranges.start(i);
    const end = ranges.end(i);
    if (ct >= start - 0.5 && ct <= end) {
      return end;
    }
  }
  return ranges.end(ranges.length - 1);
}

/**
 * Picks an untried fallback playback variant when the active stream fails.
 * Prefers H.264 streams over HEVC to maximize browser compatibility.
 */
export function pickAlternateRecoverableVariant(
  variants: PlaybackVariant[],
  currentVariant: PlaybackVariant | null,
  triedUrls: ReadonlySet<string>
): PlaybackVariant | null {
  const candidates = variants.filter(
    (v) =>
      v.isAvailable &&
      v.url &&
      v.url !== currentVariant?.url &&
      !triedUrls.has(v.url)
  );
  if (candidates.length === 0) return null;

  const h264Candidates = candidates.filter(
    (v) => !v.codec || v.codec.toLowerCase() !== "hevc"
  );
  const pool = h264Candidates.length > 0 ? h264Candidates : candidates;

  return [...pool].sort((a, b) => (b.quality ?? 0) - (a.quality ?? 0))[0] ?? null;
}

export function safePlayVideo(el: HTMLVideoElement | null): void {
  if (!el) return;
  try {
    const maybePromise = el.play();
    if (maybePromise && typeof maybePromise.catch === "function") {
      maybePromise.catch(() => {});
    }
  } catch {
    // Ignore autoplay denials or test environments without HTMLMediaElement.play
  }
}

export function getVendorFullscreenElement(): Element | null {
  if (typeof document === "undefined") return null;
  const doc = document as Document & {
    webkitFullscreenElement?: Element | null;
    mozFullScreenElement?: Element | null;
  };
  return (
    document.fullscreenElement ??
    doc.webkitFullscreenElement ??
    doc.mozFullScreenElement ??
    null
  );
}

export async function requestElementFullscreen(
  el: HTMLElement | null
): Promise<boolean> {
  if (!el || typeof document === "undefined") return false;
  const target = el as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
    mozRequestFullScreen?: () => Promise<void> | void;
  };
  try {
    if (typeof target.requestFullscreen === "function") {
      await target.requestFullscreen();
      return Boolean(getVendorFullscreenElement());
    }
    if (typeof target.webkitRequestFullscreen === "function") {
      await target.webkitRequestFullscreen();
      return Boolean(getVendorFullscreenElement());
    }
    if (typeof target.mozRequestFullScreen === "function") {
      await target.mozRequestFullScreen();
      return Boolean(getVendorFullscreenElement());
    }
  } catch {
    return false;
  }
  return false;
}

export async function exitDocumentFullscreen(): Promise<void> {
  if (typeof document === "undefined" || !getVendorFullscreenElement()) return;
  const doc = document as Document & {
    webkitExitFullscreen?: () => Promise<void> | void;
    mozCancelFullScreen?: () => Promise<void> | void;
  };
  try {
    if (typeof document.exitFullscreen === "function") {
      await document.exitFullscreen();
    } else if (typeof doc.webkitExitFullscreen === "function") {
      await doc.webkitExitFullscreen();
    } else if (typeof doc.mozCancelFullScreen === "function") {
      await doc.mozCancelFullScreen();
    }
  } catch {
    // Ignore fullscreen exit errors
  }
}

export async function lockLandscapeOrientationIfSupported(): Promise<boolean> {
  if (typeof window === "undefined" || typeof screen === "undefined") {
    return false;
  }
  const orientation = screen.orientation as ScreenOrientation & {
    lock?: (orientation: "landscape" | "portrait" | "any") => Promise<void>;
  };
  if (!orientation || typeof orientation.lock !== "function") {
    return false;
  }
  try {
    await orientation.lock("landscape");
    return true;
  } catch {
    // Not supported on iOS Safari, desktop browsers, or non-fullscreen contexts
    return false;
  }
}

export function unlockOrientationSafely(): void {
  if (typeof screen === "undefined") return;
  try {
    if (typeof screen.orientation?.unlock === "function") {
      screen.orientation.unlock();
    }
  } catch {
    // Ignore unlock errors
  }
}
