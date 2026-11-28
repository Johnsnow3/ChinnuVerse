import { describe, expect, it } from "vitest";
import { formatRuntimeFromSeconds, sanitizeFilenameSegment } from "../utils";

describe("formatRuntimeFromSeconds", () => {
  it("formats minutes and hours cleanly", () => {
    expect(formatRuntimeFromSeconds(0)).toBeNull();
    expect(formatRuntimeFromSeconds(2700)).toBe("45m");
    expect(formatRuntimeFromSeconds(3600)).toBe("1h");
    expect(formatRuntimeFromSeconds(11640)).toBe("3h 14m");
  });
});

describe("sanitizeFilenameSegment", () => {
  it("strips unsafe filesystem and path traversal characters", () => {
    expect(sanitizeFilenameSegment("../../Titanic: 1997? *HD*")).toBe(
      "Titanic_1997_HD"
    );
    expect(sanitizeFilenameSegment("   ")).toBe("ChinnuVerse_Media");
  });
});
