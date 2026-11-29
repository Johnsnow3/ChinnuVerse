# ChinnuVerse — Railway Production Deployment & Rollback Runbook

## 1. Prerequisites
- GitHub repository pushed (`Johnsnow3/ChinnuVerse`, `main` branch)
- Supabase project provisioned (`https://<ref>.supabase.co`) with SQL migrations applied
- Railway account connected to GitHub

---

## 2. Database & Auth Preparation (Supabase)
Apply all versioned SQL migrations in [`supabase/migrations/`](../supabase/migrations/202611280001_initial_schema.sql) in exact order:
1. `202611280001_initial_schema.sql`
2. `202611280002_rls_and_triggers.sql`
3. `202611280003_seed_defaults.sql`
4. `202611290001_api_provider_settings.sql` (Admin-controlled API provider priority & health telemetry; seeds `jsmoviebox` as Primary and `moviebox` as Secondary)

Configure **Supabase Dashboard → Authentication → URL Configuration**:
- **Site URL:** `https://<your-production-domain>`
- **Additional Redirect URLs:**
  - `https://<your-production-domain>/auth/callback`
  - `https://<your-staging-domain>/auth/callback`
  - `http://localhost:3000/auth/callback`

---

## 3. Railway Project Configuration
1. **Create Project:** In Railway, click **New Project → Deploy from GitHub repo** and select `ChinnuVerse`.
2. **Build & Start Settings** (also codified in [`railway.json`](../railway.json)):
   - Builder: `RAILPACK` (Node `>=22.0.0` declared in `package.json` `engines`)
   - Build command: `npm run build`
   - Start command: `npm start` (`next start -H 0.0.0.0 -p ${PORT:-3000}`)
   - Healthcheck path: `/api/health` (`healthcheckTimeout: 60`)
   - Restart policy: `ON_FAILURE` (max retries `3`)

---

## 4. Production Environment Variables
Configure these variables inside **Railway → Service → Variables** (never commit secrets):

| Variable | Visibility | Purpose |
|---|---|---|
| `NODE_ENV` | Server | `production` |
| `APP_BASE_URL` | Server | Canonical `https://...` origin |
| `NEXT_PUBLIC_APP_URL` | Client & Metadata | Canonical `https://...` origin |
| `MOVIEBOX_API_BASE_URL` | Server | MovieBox provider endpoint (`https://movieboxapi.vercel.app`, default Secondary; dynamically prioritized at `/admin/providers`) |
| `JSMOVIEBOX_API_BASE_URL` | Server | JSMovieBox provider endpoint (`https://jsmovieboxapi.vercel.app`, default Primary; dynamically prioritized at `/admin/providers`) |
| `NEXT_PUBLIC_SUPABASE_URL` | Client | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Client | Supabase public anon key |
| `SUPABASE_URL` | Server | Supabase project URL |
| `SUPABASE_ANON_KEY` | Server | Supabase anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server-Only Secret** | Privileged admin operations & bootstrap (never expose in `NEXT_PUBLIC_*`) |
| `ADMIN_BOOTSTRAP_EMAILS` | **Server-Only** | Comma-separated verified emails promoted on server auth load |
| `NEXT_PUBLIC_TELEGRAM_URL` | Client | `https://t.me/TheWhiteWraith` |
| `NEXT_PUBLIC_TELEGRAM_CHANNEL_URL` | Client | `https://t.me/MovieBeastXZone` |

---

## 5. Admin Bootstrap Instructions
1. Set `ADMIN_BOOTSTRAP_EMAILS=your-admin@example.com` in Railway environment variables.
2. Sign up at `/auth/sign-up` and confirm the email address (`email_confirmed_at` must be verified).
3. On sign-in or visiting `/profile`, `getServerAuthContext()` promotes verified bootstrap emails into `public.user_roles` (`role = 'admin'`) and writes an entry to `admin_audit_log`.
4. Additional admins can then be managed safely at `/admin/users` (all changes audited and confirmed).

---

## 6. Post-Deployment Verification & Smoke Tests
1. Confirm Railway health check returns HTTP `200` on `GET https://<domain>/api/health`.
2. Run live dependency probe:
   ```bash
   curl -sSf "https://<domain>/api/health?probe=1"
   ```
3. Run end-to-end production smoke verification against the deployed URL:
   ```bash
   BASE_URL="https://<domain>" npm run smoke:e2e
   ```
4. Run live RLS verification:
   ```bash
   npm run verify:rls -- --strict
   ```

---

## 7. Monitoring & Rollback Strategy
- **Logs:** Structured JSON logs (`scope: "chinnuverse.provider"`) report `requestId`, `provider`, `routeKey`, `latencyMs`, `status`, `fallbackUsed`, and sanitized errors (no cookies, tokens, or signed media URLs).
- **Emergency App Flag Controls:** Visit `/admin/settings` to toggle `maintenance_mode` or disable `downloads_enabled` instantaneously without redeploying.
- **API Provider Priority Management:** Visit `/admin/providers` to inspect health telemetry and swap Primary / Secondary routing between JSMovieBox API (default Primary) and MovieBox API (default Secondary) with immediate database persistence and audit logging.
- **Railway Rollback:** In **Railway → Deployments**, select the previous known-good deployment and click **Redeploy / Rollback**.
- **Database Migration Safety:** All schema changes under `supabase/migrations/` are additive and backward-compatible (`if not exists` / nullable columns). Only rollback schema changes with explicit tested SQL scripts after taking a Supabase point-in-time backup.
