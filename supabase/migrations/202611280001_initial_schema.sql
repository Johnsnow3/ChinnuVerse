-- ChinnuVerse M8 Initial Schema
-- Matches 05_BACKEND_SCHEMA.md with strict foreign keys, checks, and indexes.

-- 1. User Profiles (safe columns only; role is intentionally excluded)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. User Roles (server/admin managed only; prevents self-promotion)
create table if not exists public.user_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'user' check (role in ('user', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

create index if not exists idx_user_roles_role on public.user_roles (role);

-- 3. Watchlist Items
create table if not exists public.watchlist_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider_key text not null check (provider_key in ('moviebox', 'jsmoviebox')),
  subject_id text not null check (char_length(subject_id) between 1 and 80),
  detail_path text,
  media_type text not null check (media_type in ('movie', 'series', 'unknown')),
  title_snapshot text not null,
  poster_snapshot text,
  year_snapshot integer,
  rating_snapshot numeric(3, 1),
  added_at timestamptz not null default now(),
  unique (user_id, provider_key, subject_id)
);

create index if not exists idx_watchlist_user_added
  on public.watchlist_items (user_id, added_at desc);

-- 4. Watched Items
create table if not exists public.watched_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider_key text not null check (provider_key in ('moviebox', 'jsmoviebox')),
  subject_id text not null check (char_length(subject_id) between 1 and 80),
  detail_path text,
  media_type text not null check (media_type in ('movie', 'series', 'unknown')),
  title_snapshot text not null,
  poster_snapshot text,
  year_snapshot integer,
  rating smallint check (rating is null or (rating >= 1 and rating <= 10)),
  watched_at timestamptz not null default now(),
  unique (user_id, provider_key, subject_id)
);

create index if not exists idx_watched_user_at
  on public.watched_items (user_id, watched_at desc);

-- 5. Playback Progress (per user / title / season / episode)
create table if not exists public.playback_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider_key text not null check (provider_key in ('moviebox', 'jsmoviebox')),
  subject_id text not null check (char_length(subject_id) between 1 and 80),
  detail_path text,
  media_type text not null check (media_type in ('movie', 'series', 'unknown')),
  title_snapshot text not null,
  poster_snapshot text,
  season_number integer not null default 0 check (season_number >= 0),
  episode_number integer not null default 0 check (episode_number >= 0),
  position_seconds integer not null default 0 check (position_seconds >= 0),
  duration_seconds integer not null default 0 check (duration_seconds >= 0),
  completed boolean not null default false,
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (user_id, provider_key, subject_id, season_number, episode_number)
);

create index if not exists idx_progress_user_updated
  on public.playback_progress (user_id, updated_at desc);

-- 6. User Preferences
create table if not exists public.user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  preferred_quality integer check (preferred_quality is null or preferred_quality in (360, 480, 720, 1080)),
  subtitle_language text,
  subtitle_font_size text not null default 'md' check (subtitle_font_size in ('sm', 'md', 'lg')),
  subtitle_bg_opacity numeric(3, 2) not null default 0.75 check (subtitle_bg_opacity >= 0 and subtitle_bg_opacity <= 1),
  autoplay_next boolean not null default false,
  playback_speed numeric(3, 2) not null default 1.00 check (playback_speed >= 0.50 and playback_speed <= 2.00),
  updated_at timestamptz not null default now()
);

-- 7. Download History (metadata only; never signed URLs or tokens)
create table if not exists public.download_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider_key text not null check (provider_key in ('moviebox', 'jsmoviebox')),
  subject_id text not null check (char_length(subject_id) between 1 and 80),
  detail_path text,
  media_type text not null check (media_type in ('movie', 'series', 'unknown')),
  title_snapshot text not null,
  season_number integer check (season_number is null or season_number >= 0),
  episode_number integer check (episode_number is null or episode_number >= 0),
  quality_label text not null,
  format text not null default 'MP4',
  size_bytes bigint check (size_bytes is null or size_bytes >= 0),
  file_name text not null,
  status text not null check (status in ('started', 'downloading', 'handed_off', 'completed', 'failed', 'cancelled')),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  error_code text
);

create index if not exists idx_download_history_user_started
  on public.download_history (user_id, started_at desc);

-- 8. Curated Collections & Items (public when published; admin managed)
create table if not exists public.collections (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  slug text not null unique,
  description text,
  poster_url text,
  created_by uuid references auth.users(id) on delete set null,
  is_featured boolean not null default false,
  display_order integer not null default 0,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_collections_display_order
  on public.collections (display_order asc, published_at desc);

create table if not exists public.collection_items (
  id uuid primary key default gen_random_uuid(),
  collection_id uuid not null references public.collections(id) on delete cascade,
  provider_key text not null check (provider_key in ('moviebox', 'jsmoviebox')),
  subject_id text not null,
  detail_path text,
  media_type text not null check (media_type in ('movie', 'series', 'unknown')),
  title_snapshot text not null,
  poster_snapshot text,
  display_order integer not null default 0,
  unique (collection_id, provider_key, subject_id)
);

create index if not exists idx_collection_items_collection
  on public.collection_items (collection_id, display_order asc);

-- 9. Site Settings & Announcements
create table if not exists public.site_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  active boolean not null default false,
  starts_at timestamptz,
  ends_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_announcements_active_window
  on public.announcements (active, starts_at, ends_at);

-- 10. Provider Health Events & Admin Audit Log
create table if not exists public.provider_health_events (
  id uuid primary key default gen_random_uuid(),
  provider_key text not null check (provider_key in ('moviebox', 'jsmoviebox')),
  route_key text not null,
  status_code integer,
  latency_ms integer,
  event_type text not null,
  sanitized_error text,
  occurred_at timestamptz not null default now()
);

create index if not exists idx_provider_health_occurred
  on public.provider_health_events (occurred_at desc);

create table if not exists public.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null,
  target_type text not null,
  target_id text,
  safe_metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_admin_audit_created
  on public.admin_audit_log (created_at desc);
