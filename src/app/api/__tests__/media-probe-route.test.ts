import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as authMod from "@/lib/admin/auth";
import { POST } from "../media/probe/route";

describe("POST /api/media/probe", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects non-allowlisted or localhost URLs with HTTP 403", async () => {
    const res = await POST(
      new NextRequest("http://localhost:3000/api/media/probe", {
        method: "POST",
        body: JSON.stringify({ url: "http://127.0.0.1:8080/secret.mp4" }),
      })
    );
    expect(res.status).toBe(403);
  });

  it("returns redacted boolean flags for non-admins and full Range headers + redacted endpoint for admins", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(new Uint8Array([0, 1]), {
        status: 206,
        headers: {
          "content-type": "video/mp4",
          "content-length": "2",
          "accept-ranges": "bytes",
          "content-range": "bytes 0-1/183816875",
        },
      })
    );

    const signedUrl =
      "https://proxy.fastdevelopers.in/api/proxy?url=https%3A%2F%2Fbcdnxw.hakunaymatata.com%2Fv.mp4%3Fsign%3Dsecret_tok%26t%3D9999999";

    vi.spyOn(authMod, "isCurrentRequestAdmin").mockResolvedValueOnce(false);
    const guestRes = await POST(
      new NextRequest("http://localhost:3000/api/media/probe", {
        method: "POST",
        body: JSON.stringify({ url: signedUrl }),
      })
    );
    expect(guestRes.status).toBe(200);
    const guestJson = await guestRes.json();
    expect(guestJson).toEqual({
      ok: true,
      expiredLikely: false,
      retryable: false,
    });
    expect(guestJson.endpointLabel).toBeUndefined();
    expect(guestJson.host).toBeUndefined();

    vi.spyOn(authMod, "isCurrentRequestAdmin").mockResolvedValueOnce(true);
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(new Uint8Array([0, 1]), {
        status: 206,
        headers: {
          "content-type": "video/mp4",
          "content-length": "2",
          "accept-ranges": "bytes",
          "content-range": "bytes 0-1/183816875",
        },
      })
    );
    const adminRes = await POST(
      new NextRequest("http://localhost:3000/api/media/probe", {
        method: "POST",
        body: JSON.stringify({ url: signedUrl }),
      })
    );
    expect(adminRes.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledWith(
      signedUrl,
      expect.objectContaining({
        headers: expect.objectContaining({ Range: "bytes=0-1" }),
      })
    );

    const bodyText = await adminRes.text();
    const json = JSON.parse(bodyText);
    expect(json.ok).toBe(true);
    expect(json.statusCode).toBe(206);
    expect(json.contentType).toBe("video/mp4");
    expect(json.acceptRanges).toBe("bytes");
    expect(json.contentRange).toBe("bytes 0-1/183816875");
    expect(json.endpointLabel).toBe("https://proxy.fastdevelopers.in/api/proxy");
    expect(bodyText).not.toContain("secret_tok");
    expect(bodyText).not.toContain("bcdnxw.hakunaymatata.com");
  });

  it("flags expiredLikely on HTTP 403/410 from upstream media host", async () => {
    vi.spyOn(authMod, "isCurrentRequestAdmin").mockResolvedValueOnce(true);
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("Expired", {
        status: 410,
        headers: { "content-type": "text/plain" },
      })
    );

    const res = await POST(
      new NextRequest("http://localhost:3000/api/media/probe", {
        method: "POST",
        body: JSON.stringify({
          url: "https://proxy.fastdevelopers.in/api/proxy?url=https%3A%2F%2Fbcdnxw.hakunaymatata.com%2Fv.mp4%3Fsign%3Dold",
        }),
      })
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(false);
    expect(json.statusCode).toBe(410);
    expect(json.expiredLikely).toBe(true);
  });
});
