/**
 * Converts SubRip (.srt) caption payloads into WebVTT (.vtt) format.
 * Handles UTF-8 BOM, CRLF line endings, comma decimal separators,
 * short MM:SS,mmm timestamps, and optional millisecond sync offset.
 */

function parseTimestampToMs(raw: string): number | null {
  const cleaned = raw.trim().replace(",", ".");
  const parts = cleaned.split(":");
  if (parts.length === 3) {
    const hours = Number(parts[0]);
    const mins = Number(parts[1]);
    const secs = Number(parts[2]);
    if (![hours, mins, secs].every(Number.isFinite)) return null;
    return Math.round((hours * 3600 + mins * 60 + secs) * 1000);
  }
  if (parts.length === 2) {
    const mins = Number(parts[0]);
    const secs = Number(parts[1]);
    if (![mins, secs].every(Number.isFinite)) return null;
    return Math.round((mins * 60 + secs) * 1000);
  }
  return null;
}

function formatMsToVtt(msInput: number): string {
  const clamped = Math.max(0, Math.round(msInput));
  const hours = Math.floor(clamped / 3_600_000);
  const mins = Math.floor((clamped % 3_600_000) / 60_000);
  const secs = Math.floor((clamped % 60_000) / 1000);
  const millis = clamped % 1000;

  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(
    secs
  ).padStart(2, "0")}.${String(millis).padStart(3, "0")}`;
}

export function convertSrtToVtt(rawSrt: string, offsetMs = 0): string {
  if (!rawSrt || typeof rawSrt !== "string") {
    return "WEBVTT\n\n";
  }

  // Strip UTF-8 BOM and normalize line endings
  const normalized = rawSrt.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trim();
  if (!normalized) {
    return "WEBVTT\n\n";
  }

  // If upstream already returned WebVTT, pass through safely (normalizing BOM/CRLF)
  if (normalized.startsWith("WEBVTT")) {
    return `${normalized}\n`;
  }

  const blocks = normalized.split(/\n{2,}/);
  const vttBlocks: string[] = [];

  for (const block of blocks) {
    const lines = block
      .split("\n")
      .map((l) => l.trimEnd())
      .filter((l) => l.length > 0);
    if (lines.length === 0) continue;

    let timeLineIdx = 0;
    // Skip numeric cue index line if present
    if (lines[0] && /^\d+$/.test(lines[0].trim())) {
      timeLineIdx = 1;
    }

    const timeLine = lines[timeLineIdx];
    if (!timeLine || !timeLine.includes("-->")) continue;

    const arrowMatch = timeLine.match(
      /^(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{3})\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{3})(.*)$/
    );
    if (!arrowMatch) continue;

    const startMs = parseTimestampToMs(arrowMatch[1] ?? "");
    const endMs = parseTimestampToMs(arrowMatch[2] ?? "");
    if (startMs === null || endMs === null) continue;

    const shiftedStart = Math.max(0, startMs + offsetMs);
    const shiftedEnd = Math.max(shiftedStart + 50, endMs + offsetMs);
    const cueSettings = arrowMatch[3]?.trim() ? ` ${arrowMatch[3].trim()}` : "";
    const textLines = lines.slice(timeLineIdx + 1);
    if (textLines.length === 0) continue;

    vttBlocks.push(
      `${formatMsToVtt(shiftedStart)} --> ${formatMsToVtt(shiftedEnd)}${cueSettings}\n${textLines.join("\n")}`
    );
  }

  if (vttBlocks.length === 0) {
    return "WEBVTT\n\n";
  }

  return `WEBVTT\n\n${vttBlocks.join("\n\n")}\n`;
}
