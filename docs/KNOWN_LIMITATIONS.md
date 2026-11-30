# ChinnuVerse — Known Limitations & Verified Upstream Constraints

Verified empirically across live API checks, Google Chrome playback/Range testing, and unit/route test suites:

1. **Verified API Hostnames vs Lookalike Domains:**
   - **Primary JSMovieBox API:** `https://jsmovieboxapi.vercel.app` (`creator: "ᴊᴏʜɴ sɴᴏᴡ🐉"`), serving progressive MP4 streams via `https://proxy.fastdevelopers.in/api/proxy` and attachment downloads via `https://proxy.fastdevelopers.in/api/proxy-download`.
   - **Secondary MovieBox API:** `https://movieboxapi.vercel.app` (`creator: "God's Zeal"`), using `https://proxy.cinemind.name.ng` (observed returning intermittent HTTP `502` / timeouts on media requests).
   - **Discrepancies Found & Guarded:** `https://jsmoviebox.vercel.app` returns HTTP `404 DEPLOYMENT_NOT_FOUND` on Vercel, and `https://moviebox.vercel.app` serves an HTML React frontend rather than JSON API endpoints. `src/lib/env.ts` detects misconfigured lookalike or swapped domains (such as `JSMOVIEBOX_API_BASE_URL` pointing to `movieboxapi.vercel.app`, `jsmoviebox.vercel.app`, or `moviebox.vercel.app`) and resolves cleanly to the verified API endpoints while emitting configuration warnings in `/api/health`.

2. **Progressive MP4 Streams & HTTP Byte Ranges (No Upstream HLS/DASH):**
   - Verified upstream `/api/media` and `/api/stream` responses return progressive `MP4` files (`hls: []`, `dash: []`) with `Accept-Ranges: bytes` and HTTP `206 Partial Content` support across seek offsets on `proxy.fastdevelopers.in`. Synthetic ABR ("Auto") options are intentionally omitted.
   - Direct CDN URLs (e.g. `bcdnw.hakunaymatata.com` / `bcdnxw.hakunaymatata.com`) return HTTP `429` hotlink errors when accessed directly from browsers without MovieBox headers, so playback and download delivery must use the provider's relay URLs (`proxy.fastdevelopers.in`).

3. **HEVC (`H.265`) Codec in Lower Qualities:**
   - Some `360p` variants are encoded as `hevc` (`H.265`), which fails on browsers lacking HEVC decoders. ChinnuVerse selects the lowest available H.264 stream first (preferring `360p`, then `480p`), never auto-switches quality on stalls or errors, and surfaces clear manual quality selection when HEVC decode fails.

4. **Sparse TV Series Episode Lists & Missing Episode Metadata:**
   - Upstream series seasons expose selectable episode numbers via `resource.seasons[].allEp` (e.g. `"1,2,4,5,6,7"`) and omit per-episode titles, thumbnails, synopses, and runtimes. ChinnuVerse displays verified episodes (`Season X · Episode Y`) without fabricating placeholder metadata.

5. **Download Routing, Signed URL Preservation & Large-File Memory Safety:**
   - `/api/downloads/prepare` resolves strictly through the configured primary provider (`jsmoviebox` by default, `allowFallback: false`) and preserves nested signed `url=` query parameters byte-for-byte without decoding/re-encoding.
   - Tracked in-browser `ReadableStream` progress + `AbortController` cancellation apply only to verified media payloads `<= 250 MB` (`IN_BROWSER_BLOB_LIMIT_BYTES`). Non-media (`text/*`, `application/json`) responses are rejected before saving, and larger/unknown-size files hand off directly to the browser/OS native download manager to avoid exhausting mobile/desktop memory.

6. **Subtitle Delivery Normalization:**
   - Upstream raw `.srt` subtitle hosts lack permissive CORS headers. ChinnuVerse proxies and converts allowlisted `.srt` tracks to WebVTT via `/api/subtitles/vtt` with UTF-8 BOM stripping and timing-offset support, avoiding `crossOrigin="anonymous"` requirements on the `<video>` element.

7. **Single-Instance In-Memory Cache & Rate Limiter:**
   - Metadata TTL caching, circuit breakers, and rate-limit buckets are scoped per Node instance (`MetadataTtlCache` and `rate-limit.ts`). Horizontal scaling across multiple Railway replicas should connect Redis if shared limits are required.
