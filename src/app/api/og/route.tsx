import { ImageResponse } from "next/og";
import { NextRequest } from "next/server";
import { BRAND } from "@/lib/env.public";
import { sanitizePublicArtworkUrl } from "@/lib/seo/metadata";

export const runtime = "nodejs";

async function fetchSafeArtworkDataUri(
  artworkUrl: string | null
): Promise<string | null> {
  if (!artworkUrl) return null;
  try {
    const res = await fetch(artworkUrl, {
      signal: AbortSignal.timeout(1800),
      headers: {
        Accept: "image/jpeg,image/png,image/webp,image/*;q=0.8",
      },
    });
    if (!res.ok) return null;
    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    if (
      !contentType.startsWith("image/jpeg") &&
      !contentType.startsWith("image/png") &&
      !contentType.startsWith("image/webp")
    ) {
      return null;
    }
    const buf = await res.arrayBuffer();
    if (buf.byteLength === 0 || buf.byteLength > 2_500_000) return null;
    const b64 = Buffer.from(buf).toString("base64");
    const mime = contentType.split(";")[0] || "image/jpeg";
    return `data:${mime};base64,${b64}`;
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const title = (sp.get("title") || BRAND.name).trim().slice(0, 100);
  const subtitle = (sp.get("subtitle") || BRAND.tagline).trim().slice(0, 140);
  const badge = (sp.get("badge") || "").trim().slice(0, 32);
  const year = (sp.get("year") || "").trim().slice(0, 8);
  const rating = (sp.get("rating") || "").trim().slice(0, 8);
  const typeParam = (sp.get("type") || "home").trim().toLowerCase();

  const typeLabel =
    typeParam === "movie"
      ? "Movie"
      : typeParam === "series"
        ? "TV Series"
        : typeParam === "ott"
          ? "OTT Hub"
          : "Streaming";

  const safeArtwork = sanitizePublicArtworkUrl(sp.get("artwork"));
  const artworkDataUri = await fetchSafeArtworkDataUri(safeArtwork);

  return new ImageResponse(
    (
      <div
        style={{
          width: "1200px",
          height: "630px",
          display: "flex",
          position: "relative",
          backgroundColor: "#0B0B0D",
          color: "#F5F0E8",
          padding: "56px 64px",
          fontFamily: "system-ui, -apple-system, sans-serif",
          overflow: "hidden",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        {/* Subtle Crimson / Dark Atmospheric Background */}
        <div
          style={{
            position: "absolute",
            top: "-120px",
            left: "-100px",
            width: "620px",
            height: "620px",
            borderRadius: "9999px",
            background:
              "radial-gradient(circle, rgba(201,29,46,0.34) 0%, rgba(11,11,13,0) 70%)",
          }}
        />
        <div
          style={{
            position: "absolute",
            bottom: "-140px",
            right: "-80px",
            width: "520px",
            height: "520px",
            borderRadius: "9999px",
            background:
              "radial-gradient(circle, rgba(232,182,90,0.12) 0%, rgba(11,11,13,0) 70%)",
          }}
        />

        {/* Left Content Column inside Safe Margins */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            height: "100%",
            width: artworkDataUri ? "690px" : "100%",
            paddingRight: artworkDataUri ? "36px" : "0px",
          }}
        >
          {/* Top Brand + Category Pills */}
          <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "10px",
                backgroundColor: "#1A1A1E",
                border: "1px solid rgba(245,240,232,0.16)",
                borderRadius: "9999px",
                padding: "10px 20px",
              }}
            >
              <div
                style={{
                  width: "12px",
                  height: "12px",
                  borderRadius: "9999px",
                  backgroundColor: "#C91D2E",
                }}
              />
              <span
                style={{
                  fontSize: "22px",
                  fontWeight: 800,
                  letterSpacing: "-0.4px",
                  color: "#F5F0E8",
                }}
              >
                ChinnuVerse
              </span>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                backgroundColor: "rgba(201,29,46,0.22)",
                border: "1px solid rgba(201,29,46,0.6)",
                borderRadius: "9999px",
                padding: "8px 18px",
                fontSize: "18px",
                fontWeight: 700,
                color: "#F5F0E8",
              }}
            >
              {badge || typeLabel}
            </div>
          </div>

          {/* Center Title + Meta + Concise Description */}
          <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
            <div
              style={{
                fontSize: title.length > 34 ? "46px" : "56px",
                fontWeight: 800,
                lineHeight: 1.08,
                letterSpacing: "-1px",
                color: "#F5F0E8",
              }}
            >
              {title}
            </div>

            {(year || rating) && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "14px",
                  fontSize: "22px",
                  fontWeight: 600,
                }}
              >
                {rating && (
                  <span style={{ color: "#E8B65A" }}>★ {rating} / 10</span>
                )}
                {year && rating && (
                  <span style={{ color: "#7C776F" }}>•</span>
                )}
                {year && <span style={{ color: "#A8A298" }}>{year}</span>}
              </div>
            )}

            <div
              style={{
                fontSize: "22px",
                lineHeight: 1.4,
                color: "#A8A298",
              }}
            >
              {subtitle}
            </div>
          </div>

          {/* Bottom Safe Margin Domain Line */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              borderTop: "1px solid rgba(245,240,232,0.12)",
              paddingTop: "18px",
              fontSize: "18px",
              color: "#A8A298",
            }}
          >
            <span>{BRAND.tagline}</span>
            <span style={{ color: "#E8B65A", fontWeight: 700 }}>
              chinnuverse.up.railway.app
            </span>
          </div>
        </div>

        {/* Right Poster Frame (only when verified public artwork loads) */}
        {artworkDataUri && (
          <div
            style={{
              display: "flex",
              width: "340px",
              height: "500px",
              borderRadius: "24px",
              overflow: "hidden",
              border: "2px solid rgba(245,240,232,0.18)",
              backgroundColor: "#1A1A1E",
              flexShrink: 0,
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={artworkDataUri}
              alt={title}
              width={340}
              height={500}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
              }}
            />
          </div>
        )}
      </div>
    ),
    {
      width: 1200,
      height: 630,
      headers: {
        "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
      },
    }
  );
}
