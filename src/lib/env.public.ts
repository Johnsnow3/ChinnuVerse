/**
 * Public, client-safe brand constants and configuration.
 * Never place secrets or server-only environment variables here.
 */

export const BRAND = {
  name: "ChinnuVerse",
  tagline: "Your Cinema. Your Universe.",
  productPromise:
    "Find something worth watching, then continue your journey in one clean experience.",
  creator: "ᴊᴏʜɴ sɴᴏᴡ🐉",
  telegramUrl:
    process.env.NEXT_PUBLIC_TELEGRAM_URL || "https://t.me/TheWhiteWraith",
  telegramHandle: "@TheWhiteWraith",
  telegramChannelUrl:
    process.env.NEXT_PUBLIC_TELEGRAM_CHANNEL_URL || "https://t.me/MovieBeastXZone",
  telegramChannelHandle: "@MovieBeastXZone",
} as const;

export function getPublicAppUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
}

export function isPublicSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}
