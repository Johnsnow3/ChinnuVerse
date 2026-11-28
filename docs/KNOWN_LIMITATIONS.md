# ChinnuVerse — Known Limitations & Empirical Upstream Constraints

Verified across M0–M10 testing against `movieboxapi.vercel.app` (Primary) and `jsmovieboxapi.vercel.app` (Fallback):

1. **Progressive MP4 Streams Only (No Upstream HLS/DASH):**
   Both verified providers return progressive `MP4` files (`hls: []`, `dash: []`). Adaptive bitrate (`Auto ABR`) switching is intentionally omitted when only discrete progressive qualities exist so the player never displays synthetic ABR options.

2. **HEVC (`H.265`) Codec in Lower Qualities:**
   Some `360p` variants are encoded as `hevc` (`H.265`), which fails on browsers lacking HEVC hardware/OS decoders (for example standard Linux Chromium). ChinnuVerse defaults to `h264` playback variants and handles `MEDIA_ERR_SRC_NOT_SUPPORTED` with clear fallback switching controls.

3. **Sparse TV Series Episode Lists & Missing Episode Metadata:**
   Upstream series seasons expose selectable episode numbers via `resource.seasons[].allEp` (for example Breaking Bad Season 1 `"1,2,4,5,6,7"`, where S1E3 has no media resource) and omit per-episode titles, thumbnails, synopses, and runtimes. ChinnuVerse strictly displays verified episodes (`Season X · Episode Y`) without inventing placeholder episode metadata.

4. **Browser Blob Transfer Threshold for Downloads:**
   Tracked in-browser `ReadableStream` progress and `AbortController` cancellation apply to authorized downloads `<= 250 MB` (`IN_BROWSER_BLOB_LIMIT_BYTES`). Files exceeding `250 MB` or reporting unknown size hand off directly to the browser/OS native download manager to avoid mobile/desktop browser memory exhaustion.

5. **Subtitle Delivery Normalization:**
   Upstream raw `.srt` subtitle hosts lack permissive CORS headers (`Access-Control-Allow-Origin`). ChinnuVerse proxies and converts allowlisted `.srt` tracks to WebVTT via `/api/subtitles/vtt` with UTF-8 BOM stripping and timing-offset support.

6. **Single-Instance In-Memory Cache & Rate Limiter:**
   Default metadata TTL caching, circuit breakers, and sliding rate-limit buckets are scoped per Node server instance (`MetadataTtlCache` and `rate-limit.ts`). If scaled horizontally across multiple Railway replicas in the future, plug Redis into `src/lib/providers/cache.ts` and `src/lib/security/rate-limit.ts`.
