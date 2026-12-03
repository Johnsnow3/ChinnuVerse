import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import {
  buildShareMetadata,
  PRODUCTION_SITE_URL,
  sanitizePublicArtworkUrl,
} from "@/lib/seo/metadata";
import { GET as getOgImage } from "../og/route";

describe("Share Card Metadata & Dynamic /api/og Image Route", () => {
  it("sanitizes artwork URLs strictly to reject localhost, private networks, and signed stream tokens", () => {
    expect(
      sanitizePublicArtworkUrl("https://pbcdnw.aoneroom.com/image/poster.jpg")
    ).toBe("https://pbcdnw.aoneroom.com/image/poster.jpg");
    expect(
      sanitizePublicArtworkUrl("http://pbcdnw.aoneroom.com/image/poster.jpg")
    ).toBeNull();
    expect(
      sanitizePublicArtworkUrl("https://127.0.0.1/secret.jpg")
    ).toBeNull();
    expect(
      sanitizePublicArtworkUrl("https://192.168.1.5/admin.jpg")
    ).toBeNull();
    expect(
      sanitizePublicArtworkUrl("https://cdn.example.com/video.mp4?token=secret")
    ).toBeNull();
  });

  it("builds complete crawler-accessible OG and Twitter metadata on production canonical domain", () => {
    const meta = buildShareMetadata({
      title: "Inception (2010)",
      description: "A thief enters dreams to plant an idea.",
      canonicalPath: "/movie/jsmoviebox/6391474290696802080",
      ogType: "video.movie",
      badge: "Movie",
      year: 2010,
      rating: 8.8,
      artworkUrl: "https://pbcdnw.aoneroom.com/image/inception.jpg",
      imageType: "movie",
    });

    expect(meta.alternates?.canonical).toBe(
      `${PRODUCTION_SITE_URL}/movie/jsmoviebox/6391474290696802080`
    );
    expect(meta.openGraph?.siteName).toBe("ChinnuVerse");
    expect((meta.openGraph as { type?: string })?.type).toBe("video.movie");
    const ogImg = Array.isArray(meta.openGraph?.images)
      ? meta.openGraph.images[0]
      : meta.openGraph?.images;
    expect((ogImg as { url: string; width: number; height: number }).width).toBe(
      1200
    );
    expect(
      (ogImg as { url: string; width: number; height: number }).height
    ).toBe(630);
    expect((meta.twitter as { card?: string })?.card).toBe(
      "summary_large_image"
    );
  });

  it("generates a 1200x630 PNG response cleanly from /api/og even with fallback gradient", async () => {
    const req = new NextRequest(
      "http://localhost:3000/api/og?title=Inception&subtitle=Dream%20heist&type=movie&year=2010&rating=8.8"
    );
    const res = await getOgImage(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("image/png");
  });
});
