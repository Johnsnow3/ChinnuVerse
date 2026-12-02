import { describe, expect, it } from "vitest";
import {
  redactUrlForLog,
  sanitizeErrorMessage,
  validateAllowedMediaUrl,
} from "../url-guard";

describe("SSRF URL allowlist & log sanitization", () => {
  it("allows verified JSMovieBox relay and CDN hosts and blocks disabled MovieBox proxy host", () => {
    expect(
      validateAllowedMediaUrl(
        "https://proxy.fastdevelopers.in/api/proxy?url=" +
          encodeURIComponent("https://bcdnxw.hakunaymatata.com/resource/vid.mp4")
      ).valid
    ).toBe(true);

    expect(
      validateAllowedMediaUrl(
        "https://h5.aoneroom.com/subtitle/test.srt?Policy=abc"
      ).valid
    ).toBe(true);

    expect(
      validateAllowedMediaUrl(
        "https://proxy.cinemind.name.ng/api/proxy?url=" +
          encodeURIComponent(
            "https://cacdn.hakunaymatata.com/subtitle/test.srt?Policy=abc"
          )
      ).valid
    ).toBe(false);
  });

  it("rejects private IPs, localhost, HTTP, credentials, and unallowlisted nested targets", () => {
    expect(validateAllowedMediaUrl("http://proxy.fastdevelopers.in/a").valid).toBe(
      false
    );
    expect(validateAllowedMediaUrl("https://127.0.0.1/secret").valid).toBe(false);
    expect(validateAllowedMediaUrl("https://169.254.169.254/latest/meta-data").valid).toBe(
      false
    );
    expect(validateAllowedMediaUrl("https://192.168.1.5/test").valid).toBe(false);
    expect(
      validateAllowedMediaUrl("https://user:pass@proxy.fastdevelopers.in/x").valid
    ).toBe(false);
    expect(
      validateAllowedMediaUrl(
        "https://proxy.fastdevelopers.in/api/proxy?url=" +
          encodeURIComponent("https://evil.attacker.invalid/pwn")
      ).valid
    ).toBe(false);
  });

  it("redacts signed parameters and bearer tokens from URLs and errors", () => {
    const redacted = redactUrlForLog(
      "https://proxy.fastdevelopers.in/api/proxy?url=" +
        encodeURIComponent(
          "https://bcdnw.hakunaymatata.com/v.mp4?sign=deadbeef12345&t=999"
        )
    );
    expect(redacted).not.toContain("deadbeef12345");
    expect(redacted).toContain("REDACTED");

    const cleanErr = sanitizeErrorMessage(
      "Fetch failed Authorization: Bearer eyJabc.def.ghi&Signature=xyz123"
    );
    expect(cleanErr).not.toContain("eyJabc.def.ghi");
    expect(cleanErr).not.toContain("xyz123");
  });
});
