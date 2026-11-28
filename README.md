# ChinnuVerse

> **Your Cinema. Your Universe.**

A production-quality cinematic movie & TV series discovery, streaming, authorized download, personal-library, and admin web platform built with Next.js App Router, TypeScript strict mode, Tailwind CSS v4, Video.js, Supabase Auth/Postgres/RLS, and a dual-provider (`MovieBox` + `JSMovieBox`) server-side architecture.

- **Creator:** ᴊᴏʜɴ sɴᴏᴡ🐉
- **Telegram:** [@TheWhiteWraith](https://t.me/TheWhiteWraith)
- **Community Channel:** [MovieBeastXZone](https://t.me/MovieBeastXZone)

---

## Milestone Progress Checklist

- [x] **M0 — Repository Inspection & API Contract Verification** (`docs/M0_API_CONTRACT_REPORT.md`, 18 sanitized fixtures in `fixtures/api/`, contract + failover harness `scripts/verify-api-contracts.mjs`)
- [x] **M1 — Project Foundation** (Next.js App Router, TypeScript strict, Tailwind v4, ESLint, env validation, design tokens, `/api/health`, brand assets in `public/brand/`)
- [x] **M2 — Design System & Brand Shell** (Navbar, Command Palette search, Footer, Telegram welcome banner, Poster cards, Rails, Loader animation, Skeletons, Toasts)
- [x] **M3 — API Adapter & Caching Layer** (`MovieBoxProvider`, `JSMovieBoxProvider`, Zod normalization, fallback, circuit breaker, SRT-to-WebVTT & SSRF guards, unit tests)
- [x] **M4 — Discovery & Home** (Homepage hero, trending, curated rails, `/discover`, `/search`, debounced suggestions, popular searches, safe discovery filter)
- [x] **M5 — Movie & Series Details** (`/movie/[providerKey]/[subjectId]`, `/series/[providerKey]/[subjectId]`, seasons, sparse `allEp` episode handling, recommendations)
- [x] **M6 — Dedicated Video Player** (`/watch/[providerKey]/[subjectId]`, Video.js progressive/HLS/HEVC handling, verified quality switching, SRT->WebVTT subtitles + settings, keyboard shortcuts, episode switching, resume progress)
- [x] **M7 — Authorized Download Workflow** (`POST /api/downloads/prepare`, unlocked quality picker, >= 500 MB confirmation, filename sanitization, <= 250 MB progress/cancel + native browser handoff, metadata-only history, `docs/M7_DOWNLOAD_AUTHORIZATION_REVIEW.md`)
- [x] **M8 — Supabase Auth, Database & RLS** (Versioned SQL migrations in `supabase/migrations/`, SSR auth routes & callback, idempotent guest-to-cloud library merge, `/watchlist`, `/watched`, `/continue-watching`, `/profile`, `/profile/settings`, live 2-user RLS verification)
- [x] **M9 — Admin Dashboard** (Server-side role verification & layout guard, KPIs, user/role management with confirmation + audit log, curated collections, announcements, site settings feature flags, provider diagnostics & cache clear, audit log export)
- [x] **M10 — QA, Production Polish & Railway Deployment** (Security headers & CSP, SEO `robots.txt` + `sitemap.xml`, FAQ/Privacy/Terms completion, responsive & E2E smoke suite, Railway deployment runbook, known limitations doc, public GitHub repository)

---

## Architecture Overview

```text
Browser (Next.js App / Video.js / Guest Local Storage)
  │
  ├──► Next.js Route Handlers & Server Components
  │      ├──► ProviderService (MovieBox Primary -> JSMovieBox Fallback, Circuit Breaker, TTL Cache)
  │      ├──► SSRF UrlGuard + SRT->WebVTT Subtitle Converter + Download Authorization
  │      └──► Supabase SSR Auth + Postgres RLS (User Library, Progress, Roles, Collections, Audit Log)
```

---

## Local Setup & Commands

1. Copy `.env.example` to `.env.local` and supply your Supabase URL, anon key, and server-only service-role key.
2. Apply SQL migrations in [`supabase/migrations/`](./supabase/migrations/) to Postgres.
3. Run development or verification commands:

```bash
npm install
npm run dev                     # Local dev server (Turbopack)
npm run lint                    # ESLint check
npm run typecheck               # Next route typegen + tsc --noEmit
npm test                        # Full Vitest suite
npm run verify:contracts:offline # Fixture + failover harness
npm run verify:rls              # Live two-user Supabase RLS check
npm run build                   # Production Next.js build
npm run smoke:e2e               # Live end-to-end smoke checks against booted server
```

---

## Documentation Index

- **API Contract Report:** [`docs/M0_API_CONTRACT_REPORT.md`](./docs/M0_API_CONTRACT_REPORT.md)
- **Download Authorization Review:** [`docs/M7_DOWNLOAD_AUTHORIZATION_REVIEW.md`](./docs/M7_DOWNLOAD_AUTHORIZATION_REVIEW.md)
- **Supabase Setup & RLS Guide:** [`docs/M8_SUPABASE_SETUP.md`](./docs/M8_SUPABASE_SETUP.md)
- **Railway Deployment Runbook & Rollback Guide:** [`docs/RAILWAY_DEPLOYMENT_RUNBOOK.md`](./docs/RAILWAY_DEPLOYMENT_RUNBOOK.md)
- **Known Upstream & Platform Limitations:** [`docs/KNOWN_LIMITATIONS.md`](./docs/KNOWN_LIMITATIONS.md)
