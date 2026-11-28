import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * Merge Tailwind utility classes deterministically without conflicts.
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/**
 * Convert upstream duration in seconds into a human-friendly runtime label.
 */
export function formatRuntimeFromSeconds(seconds?: number | null): string | null {
  if (!seconds || seconds <= 0) return null;
  const totalMinutes = Math.round(seconds / 60);
  if (totalMinutes < 60) return `${totalMinutes}m`;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

/**
 * Sanitize an arbitrary title/filename segment into safe filesystem characters.
 */
export function sanitizeFilenameSegment(input: string): string {
  return (
    input
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, "")
      .replace(/\.\.+/g, "")
      .replace(/^\.+/, "")
      .replace(/\s+/g, "_")
      .replace(/_+/g, "_")
      .replace(/^_|_$/g, "")
      .slice(0, 80) || "ChinnuVerse_Media"
  );
}
