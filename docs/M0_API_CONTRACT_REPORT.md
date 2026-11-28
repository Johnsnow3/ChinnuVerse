# ChinnuVerse — M0 API Contract Verification & Architecture Report

**Date:** 2026-11-28  
**Milestone:** M0 (API Contract Verification, Repository Audit & Architecture Alignment)  
**Primary API:** `https://movieboxapi.vercel.app` (`creator: "God's Zeal"`)  
**Fallback API:** `https://jsmovieboxapi.vercel.app` (`creator: "ᴊᴏʜɴ sɴᴏᴡ🐉"`)  
**API Docs Checked:** `https://movieboxapi.vercel.app/docs`, `https://jsmovieboxapi.vercel.app/docs`

---

## 1. Repository & Branding Inspection Findings

1. **Workspace state:** `/home/poojesh-reddy/ChinnuVerse` started empty. Note that the parent home directory `/home/poojesh-reddy` contained an unrelated git root, so M0 initialized a dedicated git repository directly in `/home/poojesh-reddy/ChinnuVerse` (`main` branch).
2. **Runtime environment verified:**
   - Node.js `v24.16.0`, npm `11.13.0`, Railway CLI (via `~/.nvm/versions/node/v24.16.0/bin`)
   - Python `3.11.4`, Git `2.39.2`
3. **Branding pack (`/home/poojesh-reddy/Downloads/ChinnuVerse_Branding_Pack/`):**
   - Authoritative spec: `CHINNUVERSE_BRAND_GUIDELINES.md`
   - Inspected 6 visual reference PNGs (`Brand_Overview_Concept.png`, `Logo_Transparent_Concept.png` [2172×724 RGBA], `Navbar_Logo_Concept.png` [2172×724 RGB], `Favicon_AppIcon_Concept.png` [1254×1254 RGB], `Loading_Animation_Storyboard.png`, `Website_Assets_Overview.png`).
   - Note on `Logo_Transparent_Concept.png`: it has an alpha channel (`RGBA`) and uses a light fill with thin dark edge outline + red filmstrip, whereas `Brand_Overview_Concept.png` and `Navbar_Logo_Concept.png` depict clean Warm White (`#F5F0E8`) typography with a Cinema Red (`#C91D2E`) play triangle inside the `C` and curved filmstrip + sparkle near `V`. In M1/M2 we will craft crisp vector SVGs faithful to the guidelines & concept sheets alongside optimized favicon/app-icon assets in `public/brand/`.

---

## 2. Verified Live API Endpoint Catalog

Both `https://movieboxapi.vercel.app` (primary) and `https://jsmovieboxapi.vercel.app` (fallback) share the same JSON envelope structure:

```json
{
  "status": "success",
  "statusCode": 200,
  "creator": "God's Zeal | ᴊᴏʜɴ sɴᴏᴡ🐉",
  "endpoint": "/api/...",
  "data": { ... }
}
```

On invalid input (tested with `subjectId=9999999999999999999`), both return HTTP `500` with:
```json
{
  "status": "error",
  "statusCode": 500,
  "creator": "...",
  "endpoint": "/api/item-details",
  "subjectId": "9999999999999999999",
  "error": "HTTP error! status: 400"
}
```

### Verified Endpoints (11 JSON + 2 Proxy Routes)

| Capability | Verified Route & Query Params | Primary vs Fallback Notes |
|---|---|---|
| Homepage | `GET /api/homepage` | Identical schema: `data.platformList` and `data.operatingList[]` containing `BANNER` (`banner.items[]`), `SUBJECTS_MOVIE` (`subjects[]`), `PLAY_LIST` (`subjects[]`), `APPOINTMENT_LIST` (`subjects[]`), `CUSTOM` (`customData.items[]`), `FILTER` (`filters[]`), `SPORT_LIVE`. |
| Trending | `GET /api/trending?page=0&perPage=18` | `0`-indexed `page`. Returns `data.subjectList[]`. Note: regional personalization differs slightly between hosts. |
| Popular Searches | `GET /api/popular-searches` | Returns `data.everyoneSearch: [{ title }]`. |
| Search | `GET /api/search?query={q}&subjectType={ALL\|MOVIES\|TV_SERIES}&page=1&perPage={n}` | `1`-indexed `page`. `MOVIES` (or `1`) filters to `subjectType: 1`; `TV_SERIES` (or `2`) filters to `subjectType: 2`. Invalid strings like `SERIES` silently fall back to `ALL`; `ANIME` returns 0 items. Returns `data.pager` + `data.items[]`. |
| Search Suggestions | `GET /api/search-suggestions?query={q}&perPage={n}` | Accepts both `perPage` and `per_page`. Returns `data.items: [{ type, word, subject }]`. |
| Item Details | `GET /api/item-details?subjectId={id}` | Returns `data.subject`, `data.stars[]`, `data.resource.seasons[]`, `data.metadata`, `data.isForbid`, `data.watchTimeLimit`. |
| Recommendations | `GET /api/recommendations?subjectId={id}&page=1&perPage=24` | Discovered live during M0 probing! Returns `data.items[]` (no `pager` object). Useful for detail page recommendations. |
| Media Bundle | `GET /api/media?subjectId={id}&detailPath={path}&season={s}&episode={e}` | Combines `data.downloads`, `data.subtitles`, and `data.stream` in one call. Use `season=0&episode=0` for movies; `season>=1&episode>=1` for series. |
| Stream Only | `GET /api/stream?subjectId={id}&detailPath={path}&season={s}&episode={e}&quality={q}` | Returns `data.data.streams[]`, `dash[]`, `hls[]`, `hasResource`, `limited`, `freeNum`. |
| Subtitles Only | `GET /api/subtitles?subjectId={id}&detailPath={path}&season={s}&episode={e}` | Returns `data.data.captions[]` wrapped in CORS-enabled proxy URLs (plus `downloads[]`). |
| Mirror Hosts | `GET /api/mirror-hosts` | Diagnostic route returning probed upstream MovieBox mirror host latencies (`v1`, `v2`, `v3`, `probed[]`). |
| Media Proxy | `GET /api/proxy?url={encoded_url}` (on relay host) | Primary uses `https://proxy.cinemind.name.ng/api/proxy`; fallback uses `https://proxy.fastdevelopers.in/api/proxy`. Supports `Range`, returns HTTP `206 Partial Content`, `Accept-Ranges: bytes`, `Access-Control-Allow-Origin: *`. |
| Download Proxy | `GET /api/proxy-download?url={encoded_url}&name={name}&quality={quality}` (on relay host) | Returns HTTP `200`/`206` with `Content-Disposition: attachment; filename="Movie_360p.mp4"`. |

*(Tested and confirmed `404` on both hosts: `/api/ranking-list`, `/api/hot`, `/api/hot-movies`, `/api/search-rank`, `/api/downloads`, `/api/detail`, `/api/movie-details`, `/api/info`, `/api/category`, `/api/categories`, `/api/genres`, `/api/staff`.)*

---

## 3. Critical Empirical Contract Findings (No Assumptions!)

1. **Stream vs Download Schema & Quality Divergence:**
   - Inside `streams[]` (`/api/stream` and `media.data.stream.data.streams`): quality field is plural string **`resolutions`** (`"480"`, `"720"`, `"1080"`), `url` points directly to the CORS-enabled stream proxy (`proxy.cinemind.name.ng` or `proxy.fastdevelopers.in`).
   - Inside `downloads[]` (`/api/media` `data.downloads.data.downloads`): quality field is singular number **`resolution`** (`360`, `480`, `720`, `1080`), with `vipLocked`, `url` (raw signed CDN URL), `streamUrl` (proxied), and `downloadUrl` / `download_url` (proxied attachment).
   - **Real discrepancy observed on Titanic (`5390197429792821032`):**
     - `downloads[]` includes `360p` (`hevc`, unlocked), `480p` (`h264`, unlocked), `720p` (`h264`, unlocked), and `1080p` (`vipLocked: true`, empty `url`/`streamUrl`/`downloadUrl`).
     - `streams[]` omits `360p` and includes playable `480p`, `720p`, and **`1080p`** (`h264`, HTTP `206` verified!).
     - Therefore: player quality options and download quality options MUST be normalized independently from `streams` (+ unlocked `downloads.streamUrl` if codec-compatible) vs unlocked `downloads` (`!vipLocked && Boolean(downloadUrl)`), and NEVER hardcoded!

2. **Container & Codec Behavior:**
   - All verified samples returned progressive **MP4** (`hls: []`, `dash: []`). Do not expose a fake "Auto ABR" option when only progressive MP4 variants exist (unless an actual `hls` or `dash` playlist is returned at runtime).
   - `360p` variants can use **`hevc` (`H.265`)**, which fails in browsers/platforms lacking HEVC decoders. Player must track `codecName`, prefer `h264` by default, and catch `MEDIA_ERR_SRC_NOT_SUPPORTED` to suggest/switch to an H.264 variant.

3. **Subtitles Require SRT-to-WebVTT Conversion & Proxy CORS:**
   - Upstream captions are `.srt` (`Content-Type: application/x-subrip`) with UTF-8 BOM (`\uFEFF`) and CRLF (`\r\n`) line endings — NOT WebVTT.
   - Raw `cacdn.hakunaymatata.com` URLs returned inside `media.data.downloads.data.captions` **lack `Access-Control-Allow-Origin` headers** (`acao=None`), so browser `fetch()` would fail CORS.
   - Proxied caption URLs from `/api/subtitles` (or rewriting via the provider's `/api/proxy`) **do** return `Access-Control-Allow-Origin: *`. Even better: our Next.js server can fetch & convert SRT -> WebVTT safely from allowlisted subtitle hosts (stripping BOM, normalizing timestamps, serving `text/vtt; charset=utf-8`) so HTML5 `<track>` / Video.js works reliably across all browsers and supports font-size/background/offset controls.

4. **Series & Sparse Episode Metadata:**
   - `subjectType`: `1` = Movie, `2` = TV Series, `5` observed on short/educational/kids playlists (`Super Simple Songs`).
   - `item-details` returns `resource.seasons[]` with `{ se, maxEp, allEp, resolutions }`.
   - **Important:** When `allEp` is non-empty (e.g. Breaking Bad Season 1: `maxEp: 7`, `allEp: "1,2,4,5,6,7"`), missing episodes actually have no media (`S1E3` verified returning `hasResource: false, streams: [], downloads: []`). We MUST derive selectable episodes from `allEp` when present, otherwise `1..maxEp`.
   - Upstream does **not** return per-episode titles, thumbnails, runtimes, or descriptions. UI must render clean minimal labels (`Season X · Episode Y`) without inventing fake episode metadata.

5. **Duration Units & Upstream Content Safety:**
   - `subject.duration` (`11640`) and media `duration` (`11687`) are in **seconds** (not minutes).
   - Upstream `/api/trending` and `/api/search-suggestions` can occasionally include adult-tagged entries (`genre: "Anime,Short,Adult"`) or adult autocomplete strings. Our server normalization layer will apply a safe-discovery filter on public homepage/suggestion rails (configurable in Admin settings) while keeping normal search accurate.

---

## 4. Document Discrepancies & Proposed Resolutions

| Area | Conflict Observed Across Docs | Proposed Resolution |
|---|---|---|
| **Visual Identity & Tokens** | `04_UI_UX_BRIEF.md` & `reelipse_clone_blueprint.md` suggest `#10100F`, amber `#E8A348`, `Instrument Serif` + `Geist`; `CHINNUVERSE_BRAND_GUIDELINES.md` mandates Midnight `#0B0B0D`, Charcoal `#1A1A1E`, Warm White `#F5F0E8`, Cinema Red `#C91D2E`, Gold `#E8B65A`, `Space Grotesk` + `Inter`, and tagline `"Your Cinema. Your Universe."` | **Use `CHINNUVERSE_BRAND_GUIDELINES.md` as authoritative** for colors, fonts, logos, favicon, loader, and tagline (`"Your Cinema. Your Universe."`), while adopting Reelipse's **layout geometry, poster-forward rails, sticky compact navbar, command-palette search modal, responsive 5/3/2 grids, and restrained hover motion**. |
| **Route Naming** | `03_APP_FLOW.md` uses `/movie/[providerKey]/[subjectId]`, `/series/[providerKey]/[subjectId]`, `/watch/[providerKey]/[subjectId]`, `/auth/sign-in`; `ChinnuVerse_Coding_Agent_Prompt.md` lists `/movie/[id]`, `/series/[id]`, `/watch/[id]`, `/login`, `/signup`. | Use **provider-scoped canonical routes** (`/movie/[providerKey]/[subjectId]`, `/series/[providerKey]/[subjectId]`, `/watch/[providerKey]/[subjectId]`, `/auth/*`) to prevent cross-provider ID collisions (`02_TRD.md`), plus clean server redirects/aliases for `/login`, `/signup`, `/forgot-password`, `/movie/[id]`, `/series/[id]`, and `/watch/[id]`. |
| **Milestone Sequence** | `07_IMPLEMENTATION_PLAN.md` puts Player in M5 and Subtitles/Series in M6; `ChinnuVerse_Coding_Agent_Prompt.md` puts Details & Series in M5 and Player in M6. | Follow `ChinnuVerse_Coding_Agent_Prompt.md` sequence: **M5 = Movie/Series Details & Episode Lists**, **M6 = Dedicated Player + Quality + Subtitles + Episode Switching + Resume**, **M7 = Downloads**, **M8 = Supabase Auth/DB/RLS**, **M9 = Admin Dashboard**, **M10 = QA & Railway Deployment**. |
| **Telegram Banner & Creator Attribution** | User prompt adds first-visit Telegram join popup (`https://t.me/MovieBeastXZone`) and creator credit (`ᴊᴏʜɴ sɴᴏᴡ🐉`, `https://t.me/TheWhiteWraith`); Reelipse blueprint had an OTT promo modal on first load. | Implement a refined, dismissible **ChinnuVerse Telegram Community Banner/Modal** on first visit (persisted in storage after dismiss/join) with link to `https://t.me/MovieBeastXZone`, and credit `ᴊᴏʜɴ sɴᴏᴡ🐉` (`https://t.me/TheWhiteWraith`) cleanly in Footer/About/Contact. |
| **Reelipse AI & Watch Party Features** | `reelipse_clone_blueprint.md` documents TMDB/JustWatch/Trakt, AI tools, and WebRTC Watch Party; `01_PRD.md` Section 6 explicitly marks watch party & AI recommendations out of scope for v1. | Keep v1 focused on the PRD/TRD deliverables powered by MovieBox/JSMovieBox + Supabase, using Reelipse solely for layout/UX inspiration. |
| **Prompt Endpoint Typos** | Prompt text contained `https://jsmovieboxapi.vercel/api/media` (missing `.app`) and `per_page=10`. | Corrected base URL is `https://jsmovieboxapi.vercel.app`; `perPage` is canonical across endpoints. |

---

## 5. Security, Proxy & Architecture Decisions for M1–M10

1. **Tech Stack:** Next.js App Router (TypeScript strict mode), Tailwind CSS + shadcn/ui component patterns, Lucide icons, Framer Motion (with `prefers-reduced-motion` support), Zod validation, Supabase SSR + Postgres + RLS, Video.js or clean progressive HTML5/HLS player wrapper (selected in M6 after confirming MP4/SRT->VTT compatibility).
2. **Server-Side Provider Abstraction (`MovieProvider`):**
   - Separate `MovieBoxProvider` (`MOVIEBOX_API_BASE_URL`) and `JSMovieBoxProvider` (`JSMOVIEBOX_API_BASE_URL`).
   - Bounded request timeout (e.g. `8000ms`), 1 bounded retry for idempotent GETs with jitter, circuit breaker (open for `30s` after consecutive upstream 5xx/timeouts), and automatic primary -> fallback failover.
   - Cache discovery/details metadata in server cache with short TTL; **never** publicly cache private user rows or expiring signed media URLs.
3. **SSRF & Media Authorization Guard:**
   - Never expose an open arbitrary-URL proxy. Any server-side subtitle converter or download/stream helper MUST validate URLs against an explicit host allowlist (`*.hakunaymatata.com`, `*.aoneroom.com`, `proxy.cinemind.name.ng`, `proxy.fastdevelopers.in`), block private/loopback/link-local IPs, strip signed tokens/cookies from logs, and enforce `!vipLocked && Boolean(url)` before exposing playback/download actions.
4. **Sanitized Fixtures & Verification Harness:**
   - 18 sanitized fixtures stored in `fixtures/api/`.
   - Executable contract & failover proof harness stored in `scripts/verify-api-contracts.mjs`.
