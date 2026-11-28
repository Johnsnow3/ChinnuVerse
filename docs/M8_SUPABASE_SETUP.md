# ChinnuVerse — M8 Supabase Setup, Migrations & Privacy Model

## 1. Environment Variables
Set the following in `.env.local` (and Railway production environment):
- `NEXT_PUBLIC_SUPABASE_URL` / `SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` / `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (**server-only** — never expose in `NEXT_PUBLIC_*` or browser bundles)
- `ADMIN_BOOTSTRAP_EMAILS` (optional comma-separated list of pre-verified emails promoted on server sign-in/session load)

## 2. Applying SQL Migrations
Run the versioned migrations in order via Supabase CLI (`supabase db push`) or the **Supabase SQL Editor**:
1. [`supabase/migrations/202611280001_initial_schema.sql`](../supabase/migrations/202611280001_initial_schema.sql)
2. [`supabase/migrations/202611280002_rls_and_triggers.sql`](../supabase/migrations/202611280002_rls_and_triggers.sql)
3. [`supabase/migrations/202611280003_seed_defaults.sql`](../supabase/migrations/202611280003_seed_defaults.sql)

## 3. Supabase Auth Redirect Allowlist
In **Supabase Dashboard → Authentication → URL Configuration**, add:
- Site URL: your app base URL (`http://localhost:3000` locally, Railway URL in production)
- Additional Redirect URLs:
  - `http://localhost:3000/auth/callback`
  - `https://<your-railway-domain>/auth/callback`

## 4. Security & RLS Summary
- Every table has Row-Level Security (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY`) enabled.
- `profiles`, `watchlist_items`, `watched_items`, `playback_progress`, `user_preferences`, and `download_history` isolate rows by `auth.uid() = user_id` (or `id` on `profiles`).
- `user_roles` has **no** client `INSERT` / `UPDATE` / `DELETE` policies — role assignment and admin changes occur strictly server-side using `SUPABASE_SERVICE_ROLE_KEY` after server admin verification (or `ADMIN_BOOTSTRAP_EMAILS` for initial verified admin bootstrap), recorded in `admin_audit_log`.
- `download_history` stores sanitized metadata and status only — never signed upstream URLs or auth tokens.
- On sign-in, guest local data merges idempotently via `POST /api/library/merge`, deduplicating `(provider_key, subject_id)` and preserving the newest `playback_progress.updated_at` timestamp.

## 5. Live RLS Verification
After applying the SQL migrations, verify live 2-user RLS isolation and auth lifecycle against your Supabase project:
```bash
node scripts/verify-supabase-rls.mjs
```
