"use client";

export type OrientationAttemptStatus =
  | "idle"
  | "locked"
  | "unsupported"
  | "rejected";

/**
 * Detects whether the current browser session is a mobile/touch viewport
 * where landscape-first OTT playback applies.
 */
export function isMobileTouchViewport(): boolean {
  if (typeof window === "undefined") return false;
  const coarse = Boolean(window.matchMedia?.("(pointer: coarse)")?.matches);
  return coarse || window.innerWidth < 900;
}

export function isPortraitViewport(): boolean {
  if (typeof window === "undefined") return false;
  return window.innerHeight > window.innerWidth;
}

/**
 * Safely requests landscape orientation via Screen Orientation API when supported.
 * Never fakes or reports success when unavailable or rejected by the browser.
 */
export async function requestOttLandscapeOrientation(): Promise<OrientationAttemptStatus> {
  if (typeof window === "undefined" || typeof screen === "undefined") {
    return "unsupported";
  }

  const orientation = screen.orientation as ScreenOrientation & {
    lock?: (orientation: "landscape" | "portrait" | "any") => Promise<void>;
  };

  if (!orientation || typeof orientation.lock !== "function") {
    return "unsupported";
  }

  try {
    await orientation.lock("landscape");
    return "locked";
  } catch {
    return "rejected";
  }
}

/**
 * Safely restores device orientation behavior on OTT player exit, error,
 * fullscreen exit, or unmount.
 */
export function restoreOttOrientationSafely(): void {
  if (typeof screen === "undefined") return;
  try {
    if (typeof screen.orientation?.unlock === "function") {
      screen.orientation.unlock();
    }
  } catch {
    // Ignore unsupported or disallowed unlock calls
  }
}
