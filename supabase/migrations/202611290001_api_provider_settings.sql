-- ChinnuVerse Admin-Controlled API Provider Priority & Health Telemetry
-- Default priority: JSMovieBox API (Primary) -> MovieBox API (Secondary / Fallback)

create table if not exists public.api_provider_settings (
  id text primary key default 'default' check (id = 'default'),
  primary_provider text not null check (primary_provider in ('moviebox', 'jsmoviebox')),
  secondary_provider text not null check (secondary_provider in ('moviebox', 'jsmoviebox')),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  constraint api_provider_settings_distinct_providers check (primary_provider <> secondary_provider)
);

drop trigger if exists trg_api_provider_settings_updated_at on public.api_provider_settings;
create trigger trg_api_provider_settings_updated_at
  before update on public.api_provider_settings
  for each row execute function public.set_updated_at();

create table if not exists public.api_provider_health (
  provider_key text primary key check (provider_key in ('moviebox', 'jsmoviebox')),
  status text not null default 'unknown' check (status in ('online', 'degraded', 'offline', 'unknown')),
  last_checked_at timestamptz,
  last_successful_at timestamptz,
  latency_ms integer,
  status_code integer,
  consecutive_failures integer not null default 0,
  last_error text,
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_api_provider_health_updated_at on public.api_provider_health;
create trigger trg_api_provider_health_updated_at
  before update on public.api_provider_health
  for each row execute function public.set_updated_at();

-- Enable RLS; only admins can read directly; mutations happen server-side via service_role
alter table public.api_provider_settings enable row level security;
alter table public.api_provider_health enable row level security;

drop policy if exists "api_provider_settings_admin_read" on public.api_provider_settings;
create policy "api_provider_settings_admin_read"
  on public.api_provider_settings for select
  to authenticated
  using (public.is_admin(auth.uid()));

drop policy if exists "api_provider_health_admin_read" on public.api_provider_health;
create policy "api_provider_health_admin_read"
  on public.api_provider_health for select
  to authenticated
  using (public.is_admin(auth.uid()));

-- Seed default configuration idempotently
insert into public.api_provider_settings (id, primary_provider, secondary_provider)
values ('default', 'jsmoviebox', 'moviebox')
on conflict (id) do nothing;

insert into public.api_provider_health (provider_key, status)
values
  ('jsmoviebox', 'unknown'),
  ('moviebox', 'unknown')
on conflict (provider_key) do nothing;
