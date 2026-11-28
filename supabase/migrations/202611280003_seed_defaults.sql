-- ChinnuVerse M8 Non-Secret Seed Defaults

insert into public.site_settings (key, value)
values
  (
    'site_branding',
    jsonb_build_object(
      'siteName', 'ChinnuVerse',
      'tagline', 'Your Cinema. Your Universe.',
      'creator', 'ᴊᴏʜɴ sɴᴏᴡ🐉',
      'telegramChannelUrl', 'https://t.me/MovieBeastXZone'
    )
  ),
  (
    'feature_flags',
    jsonb_build_object(
      'downloads_enabled', true,
      'guest_mode_enabled', true,
      'maintenance_mode', false
    )
  ),
  (
    'legal_links',
    jsonb_build_object(
      'privacyPath', '/privacy',
      'termsPath', '/terms',
      'contactUrl', 'https://t.me/TheWhiteWraith'
    )
  )
on conflict (key) do nothing;
