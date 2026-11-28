-- ChinnuVerse M8 Row-Level Security, Triggers & Privilege Isolation

-- Safe server-side admin check function (prevents policy recursion)
create or replace function public.is_admin(check_uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select check_uid is not null and exists (
    select 1
    from public.user_roles
    where user_id = check_uid
      and role = 'admin'
  );
$$;

revoke all on function public.is_admin(uuid) from public;
grant execute on function public.is_admin(uuid) to anon, authenticated;

-- Generic updated_at trigger helper
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_user_roles_updated_at on public.user_roles;
create trigger trg_user_roles_updated_at
  before update on public.user_roles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_playback_progress_updated_at on public.playback_progress;
create trigger trg_playback_progress_updated_at
  before update on public.playback_progress
  for each row execute function public.set_updated_at();

drop trigger if exists trg_user_preferences_updated_at on public.user_preferences;
create trigger trg_user_preferences_updated_at
  before update on public.user_preferences
  for each row execute function public.set_updated_at();

drop trigger if exists trg_collections_updated_at on public.collections;
create trigger trg_collections_updated_at
  before update on public.collections
  for each row execute function public.set_updated_at();

drop trigger if exists trg_site_settings_updated_at on public.site_settings;
create trigger trg_site_settings_updated_at
  before update on public.site_settings
  for each row execute function public.set_updated_at();

drop trigger if exists trg_announcements_updated_at on public.announcements;
create trigger trg_announcements_updated_at
  before update on public.announcements
  for each row execute function public.set_updated_at();

-- Bootstrap profile, user role ('user'), and default preferences on auth signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), split_part(new.email, '@', 1)),
    nullif(trim(new.raw_user_meta_data ->> 'avatar_url'), '')
  )
  on conflict (id) do nothing;

  insert into public.user_roles (user_id, role)
  values (new.id, 'user')
  on conflict (user_id) do nothing;

  insert into public.user_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Enable RLS on ALL tables
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.watchlist_items enable row level security;
alter table public.watched_items enable row level security;
alter table public.playback_progress enable row level security;
alter table public.user_preferences enable row level security;
alter table public.download_history enable row level security;
alter table public.collections enable row level security;
alter table public.collection_items enable row level security;
alter table public.site_settings enable row level security;
alter table public.announcements enable row level security;
alter table public.provider_health_events enable row level security;
alter table public.admin_audit_log enable row level security;

-- PROFILES: user reads/updates own row; admin read is authorized via is_admin()
drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin"
  on public.profiles for select
  to authenticated
  using (auth.uid() = id or public.is_admin(auth.uid()));

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- USER ROLES: read own role (or admin reads all); NO client write/insert/delete policies
drop policy if exists "user_roles_select_own_or_admin" on public.user_roles;
create policy "user_roles_select_own_or_admin"
  on public.user_roles for select
  to authenticated
  using (auth.uid() = user_id or public.is_admin(auth.uid()));

-- WATCHLIST ITEMS: strict owner-only CRUD
drop policy if exists "watchlist_select_own" on public.watchlist_items;
create policy "watchlist_select_own"
  on public.watchlist_items for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "watchlist_insert_own" on public.watchlist_items;
create policy "watchlist_insert_own"
  on public.watchlist_items for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "watchlist_update_own" on public.watchlist_items;
create policy "watchlist_update_own"
  on public.watchlist_items for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "watchlist_delete_own" on public.watchlist_items;
create policy "watchlist_delete_own"
  on public.watchlist_items for delete
  to authenticated
  using (auth.uid() = user_id);

-- WATCHED ITEMS: strict owner-only CRUD
drop policy if exists "watched_select_own" on public.watched_items;
create policy "watched_select_own"
  on public.watched_items for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "watched_insert_own" on public.watched_items;
create policy "watched_insert_own"
  on public.watched_items for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "watched_update_own" on public.watched_items;
create policy "watched_update_own"
  on public.watched_items for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "watched_delete_own" on public.watched_items;
create policy "watched_delete_own"
  on public.watched_items for delete
  to authenticated
  using (auth.uid() = user_id);

-- PLAYBACK PROGRESS: strict owner-only CRUD
drop policy if exists "progress_select_own" on public.playback_progress;
create policy "progress_select_own"
  on public.playback_progress for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "progress_insert_own" on public.playback_progress;
create policy "progress_insert_own"
  on public.playback_progress for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "progress_update_own" on public.playback_progress;
create policy "progress_update_own"
  on public.playback_progress for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "progress_delete_own" on public.playback_progress;
create policy "progress_delete_own"
  on public.playback_progress for delete
  to authenticated
  using (auth.uid() = user_id);

-- USER PREFERENCES: strict owner-only CRUD
drop policy if exists "preferences_select_own" on public.user_preferences;
create policy "preferences_select_own"
  on public.user_preferences for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "preferences_insert_own" on public.user_preferences;
create policy "preferences_insert_own"
  on public.user_preferences for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "preferences_update_own" on public.user_preferences;
create policy "preferences_update_own"
  on public.user_preferences for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "preferences_delete_own" on public.user_preferences;
create policy "preferences_delete_own"
  on public.user_preferences for delete
  to authenticated
  using (auth.uid() = user_id);

-- DOWNLOAD HISTORY: strict owner-only CRUD
drop policy if exists "download_history_select_own" on public.download_history;
create policy "download_history_select_own"
  on public.download_history for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "download_history_insert_own" on public.download_history;
create policy "download_history_insert_own"
  on public.download_history for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "download_history_update_own" on public.download_history;
create policy "download_history_update_own"
  on public.download_history for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "download_history_delete_own" on public.download_history;
create policy "download_history_delete_own"
  on public.download_history for delete
  to authenticated
  using (auth.uid() = user_id);

-- COLLECTIONS & COLLECTION ITEMS: public read ONLY for published collections
drop policy if exists "collections_public_published_read" on public.collections;
create policy "collections_public_published_read"
  on public.collections for select
  to anon, authenticated
  using (
    (published_at is not null and published_at <= now())
    or public.is_admin(auth.uid())
  );

drop policy if exists "collection_items_public_published_read" on public.collection_items;
create policy "collection_items_public_published_read"
  on public.collection_items for select
  to anon, authenticated
  using (
    exists (
      select 1
      from public.collections c
      where c.id = collection_id
        and ((c.published_at is not null and c.published_at <= now()) or public.is_admin(auth.uid()))
    )
  );

-- ANNOUNCEMENTS: public read ONLY when active & inside schedule window
drop policy if exists "announcements_public_active_read" on public.announcements;
create policy "announcements_public_active_read"
  on public.announcements for select
  to anon, authenticated
  using (
    (
      active = true
      and (starts_at is null or starts_at <= now())
      and (ends_at is null or ends_at >= now())
    )
    or public.is_admin(auth.uid())
  );

-- SITE SETTINGS: allow public read of safe allowlisted keys only; admin mutations via server
drop policy if exists "site_settings_public_allowlisted_read" on public.site_settings;
create policy "site_settings_public_allowlisted_read"
  on public.site_settings for select
  to anon, authenticated
  using (
    key in ('site_branding', 'feature_flags', 'legal_links')
    or public.is_admin(auth.uid())
  );

-- PROVIDER HEALTH & ADMIN AUDIT LOG: admin read only; server-only insert
drop policy if exists "provider_health_admin_read" on public.provider_health_events;
create policy "provider_health_admin_read"
  on public.provider_health_events for select
  to authenticated
  using (public.is_admin(auth.uid()));

drop policy if exists "admin_audit_admin_read" on public.admin_audit_log;
create policy "admin_audit_admin_read"
  on public.admin_audit_log for select
  to authenticated
  using (public.is_admin(auth.uid()));
