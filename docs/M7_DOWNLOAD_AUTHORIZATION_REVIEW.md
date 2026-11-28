# ChinnuVerse — M7 Download Authorization & Rights Review

**Milestone:** M7 (Authorized Download Workflow)  
**Date:** 2026-11-28

## 1. Authorization & Permission Model
ChinnuVerse enforces strict server-side gating before exposing or preparing any download action:

1. **No Fabricated Links:** Download choices are populated solely from upstream `/api/media` `downloads[]` entries where `vipLocked === false`, `isAvailable === true`, and a non-empty URL exists.
2. **Locked / Forbidden Content Refusal:** Titles marked `isForbid: true` or variants marked `vipLocked: true` (for example `1080p` on the M0 `Titanic` fixture) are filtered out in `normalizeMediaBundle()` and explicitly rejected with HTTP `403`/`404` by `POST /api/downloads/prepare`. No DRM bypass or paywall circumvention exists.
3. **SSRF & Open-Proxy Protection:** All delivery URLs must pass `validateAllowedMediaUrl()` (`https:` only, no embedded credentials, strict host allowlist covering verified relay and CDN domains, and recursive `url=` validation). No generic open download proxy is exposed.
4. **Operator Distribution Responsibility:** Because ChinnuVerse integrates external provider catalogs (`MovieBox` / `JSMovieBox`), the site operator must ensure distribution rights and provider terms permit downloads in the deployment region. An Admin feature flag (`downloads_enabled` in M9 `site_settings`) will allow instant global disabling if operator policy requires discovery/streaming-only operation.

## 2. Browser Delivery Mechanics & Honest Progress UX
- **Filename Sanitization:** `buildSanitizedDownloadFilename()` strips unsafe characters (`<>:"/\|?*`, control characters, path traversal sequences `..`), producing clean filenames such as `Titanic_1997_720p.mp4` or `Breaking_Bad_S01E01_480p.mp4`.
- **Large-File Confirmation:** Files `>= 500 MB` (when size is reported by the provider) require explicit user confirmation before transfer starts.
- **Tracked vs. Browser-Native Handoff:**
  - Files `<= 250 MB` attempt CORS `ReadableStream` streaming with real byte progress and real `AbortController` cancellation (`status: "cancelled"`).
  - Files `> 250 MB` (or unknown huge media / browsers rejecting large Blob memory allocation) hand off directly to the browser's native download manager (`status: "handed_off"`) with an honest status notice instead of faking in-page progress or risking mobile browser OOM crashes.
- **Zero Signed URL Persistence:** `chinnuverse_download_history_v1` (and M8 Supabase `download_history`) records metadata and status only (`titleSnapshot`, `qualityLabel`, `fileName`, `status`, timestamps, `errorCode`), never signed URLs or media blobs.
