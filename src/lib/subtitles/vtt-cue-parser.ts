export interface VttCue {
  startSec: number;
  endSec: number;
  text: string;
}

function parseVttTimestamp(raw: string): number | null {
  const parts = raw.trim().split(":");
  if (parts.length === 3) {
    const h = Number(parts[0]);
    const m = Number(parts[1]);
    const s = Number(parts[2]);
    if (![h, m, s].every(Number.isFinite)) return null;
    return h * 3600 + m * 60 + s;
  }
  if (parts.length === 2) {
    const m = Number(parts[0]);
    const s = Number(parts[1]);
    if (![m, s].every(Number.isFinite)) return null;
    return m * 60 + s;
  }
  return null;
}

export function parseVttCues(vttContent: string): VttCue[] {
  if (!vttContent || !vttContent.includes("WEBVTT")) return [];

  const blocks = vttContent.replace(/\r\n?/g, "\n").split(/\n{2,}/);
  const cues: VttCue[] = [];

  for (const block of blocks) {
    const lines = block
      .split("\n")
      .map((l) => l.trimEnd())
      .filter((l) => l.length > 0);
    if (lines.length === 0) continue;
    if (lines[0]?.startsWith("WEBVTT") || lines[0]?.startsWith("NOTE")) {
      continue;
    }

    const timingIdx = lines[0]?.includes("-->") ? 0 : 1;
    const timingLine = lines[timingIdx];
    if (!timingLine || !timingLine.includes("-->")) continue;

    const match = timingLine.match(
      /^(\d{1,2}:\d{2}(?::\d{2})?\.\d{3})\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?\.\d{3})/
    );
    if (!match) continue;

    const startSec = parseVttTimestamp(match[1] ?? "");
    const endSec = parseVttTimestamp(match[2] ?? "");
    if (startSec === null || endSec === null) continue;

    const text = lines
      .slice(timingIdx + 1)
      .join("\n")
      .replace(/<[^>]+>/g, "")
      .trim();
    if (!text) continue;

    cues.push({ startSec, endSec, text });
  }

  return cues;
}

export function getActiveCueText(cues: VttCue[], currentTimeSec: number): string {
  if (cues.length === 0) return "";
  const active = cues.filter(
    (c) => currentTimeSec >= c.startSec && currentTimeSec <= c.endSec
  );
  return active.map((c) => c.text).join("\n");
}
