import { describe, expect, it } from "vitest";
import { getActiveCueText, parseVttCues } from "../vtt-cue-parser";

describe("WebVTT cue parser", () => {
  it("parses cues and resolves active cue text at given playback timestamp", () => {
    const sampleVtt = [
      "WEBVTT",
      "",
      "00:00:05.000 --> 00:00:08.500",
      "First line",
      "Second line",
      "",
      "00:00:10.000 --> 00:00:12.000",
      "<i>Whispering</i>",
    ].join("\n");

    const cues = parseVttCues(sampleVtt);
    expect(cues).toHaveLength(2);
    expect(getActiveCueText(cues, 4)).toBe("");
    expect(getActiveCueText(cues, 6.2)).toBe("First line\nSecond line");
    expect(getActiveCueText(cues, 11)).toBe("Whispering");
  });
});
