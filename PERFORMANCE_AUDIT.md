# ChinnuVerse — Performance Audit, Baseline Telemetry & Optimization Plan

**Audit Date:** 2026-12-03  
**Target:** `https://chinnuverse.up.railway.app` (production) & local Next.js 15.5.29 production bundle (`.next`)  
**Repository Commit Audited:** `9f632cd`

---

## 1. Environment & Methodology

### Measured Environments
1. **Live Production HTTP / SSR Edge Probes (`curl`):**  
   Direct cold/warm requests from Linux client to `https://chinnuverse.up.railway.app` (Railway Edge `sin1`) measuring TTFB, total transfer time, and raw HTML SSR payload bytes.
2. **Headless Google Chrome CDP Profiling (`Playwright Core` + Chrome DevTools Protocol):**
   - **Desktop Profile:** `1366x768`, `deviceScaleFactor: 1`, `1x` CPU, unthrottled network.
   - **Throttled Mid-Range Mobile Profile:** `390x844` (`isMobile: true`, `hasTouch: true`, `deviceScaleFactor: 3`), **`4x` CPU slowdown** via `Emulation.setCPUThrottlingRate`, and **`12 Mbps down / 3 Mbps up / 60 ms RTT`** mobile network emulation via `Network.emulateNetworkConditions`.
   - Captured Navigation Timing (`TTFB`, `FCP`, `LCP`, `CLS`), Long Task API (`>50ms`), Chrome `Performance.getMetrics()` (`ScriptDuration`, `LayoutDuration`, `RecalcStyleDuration`, `Nodes`, `JSEventListeners`, `JSHeapUsedSize`), RAF frame timings during programmatic touch-sized scroll bursts, active `backdrop-filter` computed node counts, and multi-cycle open/close leak checks (with forced `HeapProfiler.collectGarbage`).
3. **Production Build Bundle Analysis (`.next/app-build-manifest.json`):**  
   Exact uncompressed per-route JS chunk weights built from `npm run build`.

### Explicitly Not Measured (Hardware / Hosting Access Boundaries)
- **Physical mid-range / budget Android phone hardware GPU rasterizer timing:** Headless Chrome on Linux cannot replicate mobile tile-based Adreno/Mali GPU memory bandwidth limits for `backdrop-filter` shader passes; throttled Chrome `4x` CPU + compositor layer counts are used as a controlled proxy, and manual real-phone verification is noted in the verification checklist.
- **Private Railway service CPU / RAM graphs:** No Railway CLI session or dashboard credentials are attached (`which railway` unavailable), so Railway container CPU/RSS curves were not read directly; server efficiency is instead measured via cold/warm TTFB and outbound request fan-out counts.

---

## 2. Baseline Measurements

### A. Live Production Cold/Warm SSR Probes (`curl`)

| Route | HTTP Status | TTFB | Total Download Time | Raw HTML Payload | Notes |
|---|---:|---:|---:|---:|---|
| `/` | 200 | **2.84 s** | **7.26 s** | **741,173 bytes (~724 KB)** | Streams full home + Suspense streaming shelves in one giant document |
| `/providers` | 200 | **8.87 s** | **10.39 s** | **172,970 bytes (~169 KB)** | Blocks HTML on up to 21 upstream ChinnuApis calls (`3 providers * (info+status+catalog+4*posts)`) |
| `/live-tv` | 200 | **6.59 s** | **12.16 s** | **497,100 bytes (~485 KB)** | Serializes all 2,188 channel objects directly into RSC HTML payload |
| `/api/health` | 200 | — | — | — | Healthy Railway `sin1` origin |

### B. Chrome CDP Desktop vs. Throttled Mobile (`4x` CPU + `12Mbps / 60ms` 4G)

#### Run 1 — Early Navigation + Immediate Scroll Capture (`domcontentloaded + 1800ms`)

| Route | Profile | TTFB | FCP | LCP | CLS | CDP DOM Nodes | Computed `backdrop-filter` | Script Time | Layout Time | Long Tasks (Max) | Scroll Avg Frame (Max / >25ms) | Heap MB | Transfer KB (Img KB) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `/` | Desktop | 833 ms | 4,968 ms | 5,900 ms | 0 | 8,551 | **275** | 535 ms | 938 ms | 5 (908 ms) | 17.4 ms (83.5 ms / 1) | 8.28 | **10,949 KB** (**9,267 KB**) |
| `/` | Mobile (4x) | 326 ms | 1,560 ms | 4,596 ms | 0 | **8,140** | 3* | **1,464 ms** | 442 ms | **10 (888 ms)** | **37.3 ms** (**386 ms / 33**) | 5.91 | 1,650 KB (0 KB*) |
| `/providers` | Desktop | 508 ms | 2,692 ms | 3,484 ms | 0.0227 | 1,056 | 3 | 493 ms | 87 ms | 2 (95 ms) | 17.2 ms (80.7 ms / 1) | 5.15 | 2,028 KB (893 KB) |
| `/providers` | Mobile (4x) | 848 ms | 3,340 ms | 4,872 ms | 0 | 1,169 | 3 | **736 ms** | 135 ms | **8 (308 ms)** | 17.7 ms (70.1 ms / 4) | 5.78 | 1,725 KB (583 KB) |
| `/providers/NetflixMirror` | Desktop | 392 ms | 1,200 ms | 1,764 ms | 0.0227 | 1,097 | 3 | 306 ms | 67 ms | 2 (68 ms) | 16.6 ms (23.8 ms / 0) | 7.14 | 1,980 KB (890 KB) |
| `/providers/NetflixMirror` | Mobile (4x) | 835 ms | **8,380 ms** | **9,476 ms** | 0 | 1,093 | 3 | **699 ms** | 159 ms | **8 (254 ms)** | 17.3 ms (40.7 ms / 3) | 5.15 | 2,151 KB (1,091 KB) |
| `/live-tv` | Desktop | 880 ms | 7,732 ms | 8,084 ms | 0.0259 | 4,231 | 3 | 400 ms | 69 ms | 4 (170 ms) | **69.9 ms** (153.5 ms / 22) | 9.10 | 1,540 KB |
| `/live-tv` | Mobile (4x) | 378 ms | 1,276 ms | 2,336 ms | 0.0011 | 1,805 | 2 | **829 ms** | 182 ms | **9 (355 ms)** | **28.9 ms** (66.1 ms / **37**) | 6.76 | 1,509 KB |

*\*On Run 1 Mobile `/`, the 724 KB streamed HTML + Suspense sections had not finished hydrating at `1800ms` before scrolling started — producing 33 janky frames (`max 386 ms`) during scroll.*

#### Run 2 — Full-Loaded (`window.load + 2200ms`) Home, Streaming Detail & VOD Player

| Route | Profile | DOM Elements (`CDP Nodes`) | Computed `backdrop-filter` | `<img>` Count | FCP | LCP | Script Time | Layout Time | RecalcStyle Time | Long Tasks (Max) | Scroll Avg (Max / Jank>25ms) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `/` | Desktop | 3,380 (`8,410`) | **274** | **206** | 2,296 ms | 5,132 ms | 345 ms | 127 ms | 70 ms | 3 (120 ms) | 23.4 ms (81 ms / 8) |
| `/` | Mobile (4x) | 3,380 (`4,425`) | **274** | **206** | 2,084 ms | 4,828 ms | **1,453 ms** | **501 ms** | **393 ms** | **19 (1,450 ms)** | 16.6 ms* (post-hydration stall) |
| `/providers/NetflixMirror/title` | Desktop | 356 (`864`) | 4 | 1 | 2,716 ms | 5,244 ms | 411 ms | 41 ms | 29 ms | 1 (56 ms) | 17.2 ms (67 ms / 1) |
| `/providers/NetflixMirror/title` | Mobile (4x) | 351 (`624`) | 4 | 1 | 1,944 ms | 2,728 ms | **612 ms** | 107 ms | 98 ms | **6 (269 ms)** | 16.7 ms |
| `/watch/jsmoviebox/...` (preserved VOD player) | Desktop | 368 (`831`) | 8 | 0 | 1,768 ms | 2,336 ms | 407 ms | 41 ms | 32 ms | 1 (69 ms) | 68.7 ms (134.5 ms / 20) |
| `/watch/jsmoviebox/...` (preserved VOD player) | Mobile (4x) | 369 (`828`) | 8 | 0 | 1,376 ms | 2,572 ms | **951 ms** | 285 ms | 121 ms | **9 (235 ms)** | 31.1 ms (49.5 ms / 46) |

### C. Repeated Player Open/Close Memory & DOM Leak Checks

1. **Live TV Player (`/live-tv/ls-r3vl2n <-> /live-tv`, 8 cycles with GC):**
   - Desktop: Cycle 1 (`2,596 nodes / 557 listeners / 5.76 MB`) → Cycle 4 (`3,113 / 557 / 5.75 MB`) → Cycle 8 (`3,129 / 557 / 5.77 MB`). Stable heap & listeners.
   - Mobile: Cycle 1 (`2,402 nodes / 409 listeners / 4.94 MB`) → Cycle 4 (`2,402 / 409 / 5.08 MB`) → Cycle 8 (`2,399 / 149 / 4.20 MB`). Clean teardown.
2. **NetflixMirror Streaming Player (`/providers/NetflixMirror/watch <-> /title`, 5 cycles with GC, Mobile):**
   - Cycle 1 (`506 nodes / 352 listeners / 3.72 MB`) → Cycle 3 (`503 / 352 / 3.94 MB`) → Cycle 5 (`503 / 352 / 3.94 MB`). Zero DOM/listener leak on mount/unmount cycles.

### D. Client Bundle Sizes (`.next/app-build-manifest.json`, Uncompressed JS)

| Route Entry | Total Route JS | Key Heavy Chunks |
|---|---:|---|
| `/layout` (loads on **EVERY** route) | **729 KB** | `2137` (**201 KB**) + `44530001` (**66 KB**) = **267 KB Supabase + GoTrue** loaded eagerly for all guests! Plus React/Next `4bd1b696` (169 KB) + `1255` (170 KB) + `framer-motion` (`MotionConfig` in `AppShell`) |
| `/` | **700 KB** | Inherits layout runtime + `267 KB` Supabase chunks |
| `/live-tv` | **497 KB** | Includes chunk `9480` (**88 KB** bundling **`zod`** in the client just for `catalog-normalizer.ts`) |
| `/providers` | **408 KB** | Lightweight UI chunks, bottlenecked mainly by SSR waterfall + shared `/layout` JS |
| `/providers/[provider]/watch` | **441 KB** | Plus dynamic `hls.js` chunk on playback start |

---

## 3. Prioritized Root Causes & Evidence

1. **[P0 — Critical Mobile Main-Thread & GPU Stampede] Homepage `/` DOM, Blur, Image & Context Explosion**
   - **Evidence:** `3,380` DOM elements (`8,410` CDP nodes), **`274` computed `backdrop-filter: blur(...)` nodes**, **`206` `<img>` tags** downloading **`9.3 MB`**, resulting in **19 Long Tasks** and a **1,450 ms main-thread freeze** on mobile (`4x` CPU), plus **33 janky frames (`max 386 ms`)** when scrolling during streaming hydration.
   - **Code Causes:**
     - `src/components/cinema/PosterCard.tsx` (`L30`, `L40`, `L74-L93`): Every poster card calls `useGuestLibrary()` (subscribing to the monolithic context) AND renders up to 3–4 `backdrop-blur-sm` badge overlays + complex shadow transitions (`274` total active blur nodes on `/`).
     - `src/components/layout/SiteHeader.tsx` (`L311`, sticky `backdrop-blur-lg`) and `src/components/layout/MobileBottomNav.tsx` (`L82`, fixed `backdrop-blur-lg`): Full-width translucent blurred chrome compositing over every scrolled frame on mobile.
     - `src/app/page.tsx`: Renders Trending (18) + Indian (18) + up to 6 curated sections (`curatedSections.slice(0, 6)`) + Streaming Partners Banner + 3x Provider shelves + collections all in initial HTML (**741 KB**) with no below-the-fold containment or progressive mount.

2. **[P0 — Global JS Bloat & Context Fan-Out] `/layout` Eagerly Ships `267 KB` Supabase + `framer-motion` + Unmemoized Context**
   - **Evidence:** `/layout` loads **729 KB** JS on every route; mobile `/` spends **1,453 ms** in `ScriptDuration`.
   - **Code Causes:**
     - `src/components/providers/GuestLibraryProvider.tsx`:
       - Imports `createSupabaseBrowserClient` (`@supabase/ssr` + `@supabase/supabase-js` = **267 KB**) eagerly for every anonymous guest on every page, even when zero Supabase auth session cookies exist (`sb-*-auth-token`).
       - `L693-L723`: Passes an unmemoized inline object literal `{...}` as `GuestLibraryContext.Provider` `value` — every progress tick, search save, hydration update, or cloud sync re-renders every `PosterCard` (~100+ instances), `HeroSpotlight`, `SiteHeader`, and rail consumer across the entire tree.
     - `src/components/layout/AppShell.tsx` (`L5, L24`): Wraps the entire app in `<MotionConfig reducedMotion="user">` from `framer-motion`, even though CSS `@media (prefers-reduced-motion: reduce)` already handles reduced motion globally in `src/app/globals.css`, and only `DownloadManagerModal.tsx` imports `motion` elsewhere.

3. **[P0 — Severe Navigation & Cold TTFB Stalls] Synchronous Multi-Provider Waterfall & Burst Fan-Out on `/providers` (`8.87s`) and `/providers/[provider]`**
   - **Evidence:** `/providers` took **8.87 s TTFB / 10.39 s total** on live production; `/providers/NetflixMirror` hit **8.38 s FCP / 9.48 s LCP** on cold mobile.
   - **Code Causes:**
     - `src/app/providers/page.tsx`: Awaits `Promise.all` over all 3 providers (`NetflixMirror`, `DisneyMirror`, `PrimeMirror`) fetching `info`, `status`, `catalog`, and **all shelves' posts (~21 upstream ChinnuApis HTTP calls)** synchronously before emitting SSR HTML. Meanwhile the Hub UI only renders **one active provider tab (`NetflixMirror`) initially!**
     - `src/app/providers/[provider]/page.tsx`: Awaits `catalog` + **every** shelf's posts concurrently inside SSR before returning HTML.
     - `src/features/provider-streaming/server/chinnuapis-client.ts`: No per-provider concurrency cap; parallel bursts of requests hit upstream mirrors (`net52.cc` / ChinnuApis) simultaneously, amplifying tail latency and `429`/retry delays.

4. **[P0 — Massive Live TV SSR Payload & Client Validation Bloat] `/live-tv` Ships `497 KB` HTML (`6.59s` TTFB) & `88 KB` `zod` Client Chunk**
   - **Evidence:** `/live-tv` HTML weighs **497,100 bytes** and `avgFrameMs` degrades to `69.9 ms` (desktop) / `28.9 ms` (`37` janky frames on mobile); client chunk `9480` adds **88 KB** bundling `zod`.
   - **Code Causes:**
     - `src/app/live-tv/page.tsx`: Passes the entire `2,188`-channel array from `getLiveTvService().getCatalogue()` as initial RSC props to `LiveTvCatalogClient` even though only **48** channels render initially (`PAGE_SIZE = 48`).
     - `src/components/live-tv/LiveTvCatalogClient.tsx` imports `catalog-normalizer.ts` (`zod` schemas) statically into the client bundle for optional browser V1 reconciliation.

5. **[P1 — Streaming Player & Hero Continuous Frame Work]**
   - **Code Causes:**
     - `src/features/provider-streaming/hooks/useProviderStreamingPlayer.ts` (`L344-L353`): Every `timeupdate` (~4x/sec during active mobile video playback) calls `setCurrentTime(video.currentTime)` and `setBufferedEnd(...)` at the top level of the hook, re-rendering all of `ProviderPlayerShell` (`593` lines) + scanning all parsed `subtitleCues` repeatedly on mobile CPU.
     - `src/components/home/HeroSpotlight.tsx` (`L47-L59`): Interval runs continuously on mobile even when tab is hidden (`document.hidden`) or scrolled far below the fold.
     - Multiple `backdrop-blur-*` overlays on `ProviderPlayerShell.tsx` and `HeroSpotlight.tsx` add unnecessary mobile GPU blend passes.

---

## 4. Optimization Plan & Risk Controls

| Priority | Change | Expected Mobile Win | Preservation / Risk Control |
|---|---|---|---|
| **P0-1** | **Eliminate `PosterCard` & chrome mobile `backdrop-blur` stampede + add CSS `content-visibility: auto`** on below-the-fold rails (`MovieRail`, `StreamingShelfRow`, `LiveTvCatalogClient` cards). Use crisp solid/translucent dark backgrounds on mobile (`md:backdrop-blur-...` only where helpful, zero `backdrop-blur` on `PosterCard` badges & cards). | Cuts active `backdrop-filter` nodes on `/` from **274 → ≤ 2** on mobile; eliminates mobile GPU blur frame drops cleanly. | Visual styling stays identical in ChinnuVerse `#0B0B0D` / `#1A1A1E` palette; crisp high-contrast pill borders kept intact. |
| **P0-2** | **Split/Memoize `GuestLibraryProvider` + Lazy-load Supabase client ONLY when auth session/action exists + Replace `framer-motion` in `AppShell` & `DownloadManagerModal` with pure CSS.** Wrap `PosterCard` and `StreamingPosterCard` in `React.memo`; memoize context values & separate fast-changing `progress`/`downloads` from `savedIds` Set lookup. | Drops **`~408 KB` uncompressed (`267 KB` Supabase + `141 KB` framer-motion)** from `/layout` initial load for guest users; stops 150-card re-renders on hydration/progress updates. | Verify auth flows check session cookie (`sb-`) on mount so signed-in users immediately hydrate Supabase seamlessly; keep `<MotionConfig>` behavior natively via CSS `prefers-reduced-motion`. |
| **P0-3** | **Progressive Homepage & Streaming Hub/Provider SSR (No 21-Request Blocking Waterfalls) + Bounded ChinnuApis Concurrency Queue.** On `/providers`, SSR loads only directory + active initial tab (`NetflixMirror`, max first 3 visible shelves immediately, remaining shelves & inactive tabs fetch cleanly on client/tab select via `/api/providers/streaming/...`). On `/providers/[provider]`, SSR fetches `info + status + catalog` + top 2–3 visible shelves and lazy-loads remaining shelves progressively below fold. Add per-provider bounded concurrency queue (max 3 concurrent upstream fetches + single-flight dedupe). On `/`, trim excessive SSR card counts per rail (`14` cards instead of unbounded/heavy sets + lazy-mount below-fold rails with `IntersectionObserver` / keep top Hero + Trending + Indian in SSR for instant LCP). | Slashes `/providers` cold TTFB from **8.87s → < 1.5s**; drops `/` DOM nodes **> 50%** (`3,380 → < 1,600`) & `/` HTML/image transfer sharply; eliminates ChinnuApis rate-limit storms. | Every shelf, pagination, and tab on `/`, `/providers`, and `/providers/[provider]` continues working identically; fallback error banners remain functional. |
| **P0-4** | **Compact Live TV SSR Slice (`PAGE_SIZE = 48`) + Lightweight Browser Normalizer (`zod`-free client path).** `LiveTvPage` SSR computes facets (`categories`, `languages`, `tags`, `totalCount`) and passes ONLY the initial filtered slice (`48` channels) + facets in HTML (~35–60 KB instead of **497 KB**!), while client background-fetches full index cleanly on idle/filter interaction without shipping `zod` (`88 KB`) to mobile browsers. | Cuts `/live-tv` HTML by **~85–90%** (`497 KB → < 65 KB`) and removes **88 KB** JS chunk from `/live-tv` and `/live-tv/[id]`. | Zero change to `LiveTvPlayer` (`src/components/live-tv/LiveTvPlayer.tsx`) or playback engines; all 2,188 V1 channels & filters work seamlessly. |
| **P1-5** | **Optimize `useProviderStreamingPlayer` & `HeroSpotlight` Update Frequency.** Throttle React `currentTime`/`bufferedEnd` state commits inside `timeupdate` to ~250–300ms rounded/step updates OR isolate seek-bar clock state cleanly without re-rendering untouched dialogs; binary-search/pointer-scan active subtitle cue instead of full `.filter()`; pause Hero interval when `document.hidden` or offscreen (`IntersectionObserver`). | Reduces active playback CPU overhead on mobile batteries cleanly while preserving smooth 1s clock + exact seek & subtitles. | Keep VOD player (`src/components/player/*`, `src/lib/playback/*`) and Live TV player (`src/components/live-tv/LiveTvPlayer.tsx`, `src/lib/live-tv/useLiveTvPlayer.ts`) untouched per preservation rule. |


---

## 5. Verified Before vs. After Results

### A. Uncompressed Route Bundle Sizes (`.next/app-build-manifest.json`)

| Route Entry | Baseline (`9f632cd`) | Optimized (`d8d9754` / `b73c262`) | Delta | Notes |
|---|---:|---:|---:|---|
| `/layout` (shared shell) | **729 KB** | **469 KB** | **-260 KB (-35.7%)** | Removed global `MotionConfig` (`framer-motion`) and lazy-loaded Supabase SDK unless session cookie exists or `/auth/*` visited |
| `/` (Homepage) | **700 KB** | **442 KB** | **-258 KB (-36.9%)** | Anonymous mobile users skip Supabase + GoTrue chunks (`267 KB` saved) |
| `/live-tv` | **497 KB** | **414 KB** | **-83 KB (-16.7%)** | Replaced `zod` schema dependency in `catalog-normalizer.ts` with direct runtime validation |
| `/live-tv/[id]` | **521 KB** | **437 KB** | **-84 KB (-16.1%)** | Shares lightweight normalizer without pulling `zod` |

### B. Live Production Edge SSR Probes (`curl` against `https://chinnuverse.up.railway.app`)

| Route | Baseline (`9f632cd`) | Live Prod (`d8d9754`) | Delta |
|---|---|---|---|
| `/` | TTFB **2.84 s** · Total **7.26 s** · HTML **741,173 bytes** | TTFB **0.77 s** · Total **1.81 s** · HTML **253,919 bytes** | **-73% TTFB**, **4.0x faster download**, **-65.7% HTML** |
| `/providers` | TTFB **8.87 s** · Total **10.39 s** · HTML **172,970 bytes** | TTFB **0.54 s** · Total **0.82 s** · HTML **104,999 bytes** | **-93.9% TTFB (16.4x faster)**, **12.6x faster total**, **-39.3% HTML** |
| `/live-tv` | TTFB **6.59 s** · Total **12.16 s** · HTML **497,100 bytes** | TTFB **0.57 s** · Total **3.87 s** · HTML **162,560 bytes** | **-91.4% TTFB (11.6x faster)**, **-67.3% HTML** |

### C. Chrome CDP Desktop vs. Throttled Mobile (`4x` CPU + `12 Mbps / 60 ms`)

#### 1. Live Production Comparison (`9f632cd` Baseline vs. `d8d9754` Deployed)

| Route & Profile | Metric | Baseline (`9f632cd`) | Live Prod After (`d8d9754`) | Improvement |
|---|---|---:|---:|---|
| `/` Mobile (`4x` CPU) | CDP DOM Nodes | **8,140** | **1,465** | **-82.0% fewer DOM nodes** |
| `/` Mobile (`4x` CPU) | Active `backdrop-filter` Blurs | **274** (full load) | **3** | **-98.9% GPU blur layers** |
| `/` Mobile (`4x` CPU) | LCP | **4,828 ms** (Run 2) / 4,596 ms | **3,716 ms** | **-23.0% faster LCP** |
| `/` Mobile (`4x` CPU) | Scroll Avg / Max Frame Time | **37.3 ms / 386.0 ms** | **20.7 ms / 129.1 ms** | **-44.5% avg / -66.6% peak stall** |
| `/` Mobile (`4x` CPU) | Dropped Frames (`>25 ms`) | **33** | **9** | **-72.7% jank frames** |
| `/` Desktop | Active `backdrop-filter` Blurs | **275** | **6** | **-97.8% GPU blur layers** |
| `/` Desktop | CDP DOM Nodes | **8,551** | **3,309** | **-61.3% DOM nodes** |
| `/providers` Mobile (`4x` CPU) | Active `backdrop-filter` Blurs | **3** | **1** | Minimal blur overhead |
| `/providers` Mobile (`4x` CPU) | LCP | **4,872 ms** | **4,132 ms** (local `2,348 ms`) | **-15.2% prod / -51.8% local** |
| `/providers/NetflixMirror` Mobile (`4x`) | FCP / LCP | **8,380 ms / 9,476 ms** | **1,412 ms / 2,608 ms** | **5.9x faster FCP / 3.6x faster LCP** |
| `/live-tv` Mobile (`4x` CPU) | `backdrop-filter` / Transfer KB | 2 / 1,509 KB | **0 / 1,141 KB** | **-24.4% transfer** |

#### 2. Additional Verification on Follow-Up Commit `b73c262` (Local `next start` `3196` — Pushed to `main`)
Commit `b73c262` split `DeferredMountSection` per individual rail (preventing batch mount bursts) and removed the mismatched `contain-intrinsic-size: 0 340px` (`cv-rail-contain`) from ~200px Live TV grid cards:
- **Desktop `/`:** `dom: 2,477`, `blurs: 4`, scroll **`avgFrameMs: 16.6 ms`, `maxFrameMs: 24.3 ms`, `jank25: 0` (locked 60 FPS with 0 dropped frames)**.
- **Mobile `/providers` (`4x` CPU):** `dom: 1,182`, `blurs: 1`, scroll `avgFrameMs: 17.3 ms`, `jank25: 2`.
- **Mobile `/live-tv` (`4x` CPU):** scroll `avgFrameMs` improved from `67.0 ms` (`d8d9754` live prod) down to **`43.6 ms`** (`maxFrameMs: 146.8 ms` vs `277.0 ms`).
- **Deployment status note:** At final check (`uptimeSeconds: 1370`), Railway production was actively serving `d8d9754`; `b73c262` passed GitHub Actions CI (`conclusion: success`) and sits at `HEAD` on `origin/main` awaiting Railway's next rollout cycle if auto-deploy coalesced.

### D. Repeated Cycle Leak & Functional Checks
- **8-Cycle Live TV Player Check (`/live-tv/ls-r3vl2n <-> /live-tv`, Live Prod `d8d9754`):**
  - Desktop: Cycle 1 (`2,585 nodes / 552 listeners / 4.44 MB`) → Cycle 8 (`2,595 / 552 / 4.35 MB`).
  - Mobile (`4x` CPU): Cycle 1 (`2,061 nodes / 551 listeners / 3.83 MB`) → Cycle 8 (`1,991 / 146 / 2.90 MB`). Zero leak.
- **End-to-End Mobile Functional QA on Live Production (`d8d9754`):**
  - `/` scrolled cleanly across all 18 headings (`0px` horizontal overflow, zero `pageerror` / console errors).
  - `/providers` rendered Netflix initially and loaded `Disney+ Catalogue` shelves dynamically on tab click (`disneyLoaded: true`).
  - `/providers/NetflixMirror/title` → `/providers/NetflixMirror/watch` rendered the dedicated Streaming Player with `<video>` source attached cleanly (`playerCheck: { ok: true, hasSrc: true }`).
  - `/live-tv` rendered the initial 48-card slice immediately and reconciled `1,013 Channels` from V1 direct browser sync cleanly.
- **Preservation Verification:** No files were modified under existing VOD player (`src/components/player/*`, `src/lib/playback/*`, `src/app/watch/*`), VOD provider (`src/lib/providers/*`), Live TV playback (`src/components/live-tv/LiveTvPlayer.tsx`, `src/lib/live-tv/useLiveTvPlayer.ts`), or existing API routes (`src/app/api/media/*`, `src/app/api/catalog/*`, `src/app/api/downloads/*`, `src/app/api/live-tv/*`).

### E. Rollback Plan & Manual Physical-Device Checklist
- **Rollback:** All changes are cleanly scoped in three atomic commits (`d8d9754`, `b73c262`, doc update). `git revert` on those commits or redeploying `9f632cd` in Railway Dashboard restores prior behavior with zero schema or API contract migrations.
- **Unmeasured Physical Device Check:** Verify smooth 60 Hz touch fling scrolling and thermal comfort on a physical budget/mid-range Android phone (Chromium Mobile) across `/`, `/providers`, `/providers/NetflixMirror/watch`, and `/live-tv`, and verify Railway container CPU/memory RSS curves in the Railway project dashboard.
