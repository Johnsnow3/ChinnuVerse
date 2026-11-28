import { describe, expect, it } from "vitest";
import { convertSrtToVtt } from "../srt-to-vtt";

describe("convertSrtToVtt", () => {
  it("strips UTF-8 BOM, normalizes CRLF, and converts SRT cue timestamps to WebVTT", () => {
    const sampleSrt =
      "\uFEFF1\r\n00:00:05,417 --> 00:00:10,417\r\n(fanfare playing)\r\n\r\n2\r\n00:00:20,083 --> 00:00:22,959\r\nLine one\r\nLine two\r\n";

    const vtt = convertSrtToVtt(sampleSrt);
    expect(vtt.startsWith("WEBVTT\n\n")).toBe(true);
    expect(vtt).toContain("00:00:05.417 --> 00:00:10.417\n(fanfare playing)");
    expect(vtt).toContain("00:00:20.083 --> 00:00:22.959\nLine one\nLine two");
    expect(vtt).not.toContain("\uFEFF");
    expect(vtt).not.toContain("\r");
  });

  it("applies positive and negative sync offsets while clamping at 00:00:00.000", () => {
    const srt = "1\n00:00:01,000 --> 00:00:03,000\nHello world\n";
    const delayed = convertSrtToVtt(srt, 1500);
    expect(delayed).toContain("00:00:02.500 --> 00:00:04.500");

    const earlyClamped = convertSrtToVtt(srt, -2000);
    expect(earlyClamped).toContain("00:00:00.000 --> 00:00:01.000");
  });

  it("handles empty or already-VTT inputs gracefully", () => {
    expect(convertSrtToVtt("")).toBe("WEBVTT\n\n");
    expect(convertSrtToVtt("WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nHi")).toContain(
      "WEBVTT"
    );
  });
});
