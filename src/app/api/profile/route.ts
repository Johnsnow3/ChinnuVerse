import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerAuthContext } from "@/lib/supabase/server";
import {
  isSchemaMissingError,
  mapPreferencesRow,
} from "@/lib/library/supabase-repo";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store, max-age=0" };

function isSafeAvatarUrl(raw: string): boolean {
  if (!raw) return true;
  if (raw.startsWith("/")) return !raw.startsWith("//");
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

const profilePatchSchema = z.object({
  displayName: z.string().trim().min(1).max(60).optional(),
  avatarUrl: z
    .string()
    .trim()
    .max(300)
    .refine(isSafeAvatarUrl, "Avatar URL must be https or a local asset path.")
    .nullable()
    .optional(),
  preferences: z
    .object({
      preferredQuality: z
        .union([
          z.literal(360),
          z.literal(480),
          z.literal(720),
          z.literal(1080),
          z.null(),
        ])
        .optional(),
      subtitleLanguage: z.string().trim().max(48).nullable().optional(),
      subtitleFontSize: z.enum(["sm", "md", "lg"]).optional(),
      subtitleBgOpacity: z.number().min(0).max(1).optional(),
      autoplayNext: z.boolean().optional(),
      playbackSpeed: z.number().min(0.5).max(2).optional(),
    })
    .optional(),
});

export async function GET() {
  const ctx = await getServerAuthContext();
  if (!ctx.configured) {
    return NextResponse.json(
      { error: "Supabase authentication is not configured." },
      { status: 503, headers: NO_STORE }
    );
  }
  if (!ctx.user || !ctx.supabase) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401, headers: NO_STORE }
    );
  }

  const { data: prefsRow, error: prefsErr } = await ctx.supabase
    .from("user_preferences")
    .select("*")
    .eq("user_id", ctx.user.id)
    .maybeSingle();

  if (isSchemaMissingError(prefsErr)) {
    return NextResponse.json(
      {
        profile: ctx.profile,
        preferences: mapPreferencesRow(null),
        schemaPending: true,
      },
      { headers: NO_STORE }
    );
  }

  return NextResponse.json(
    {
      profile: ctx.profile,
      preferences: mapPreferencesRow(
        (prefsRow as Record<string, unknown> | null) ?? null
      ),
      schemaPending: false,
    },
    { headers: NO_STORE }
  );
}

export async function PATCH(request: NextRequest) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`profile-patch:${ip}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many profile update requests." },
      { status: 429, headers: NO_STORE }
    );
  }

  const ctx = await getServerAuthContext();
  if (!ctx.configured || !ctx.supabase) {
    return NextResponse.json(
      { error: "Supabase authentication is not configured." },
      { status: 503, headers: NO_STORE }
    );
  }
  if (!ctx.user) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401, headers: NO_STORE }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400, headers: NO_STORE }
    );
  }

  // Strictly ignore any attempt to pass role / userId in request body; validate allowed fields only
  const parsed = profilePatchSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid profile or preferences values." },
      { status: 400, headers: NO_STORE }
    );
  }

  const { displayName, avatarUrl, preferences } = parsed.data;

  try {
    if (displayName !== undefined || avatarUrl !== undefined) {
      const { error: profErr } = await ctx.supabase
        .from("profiles")
        .upsert(
          {
            id: ctx.user.id,
            ...(displayName !== undefined ? { display_name: displayName } : {}),
            ...(avatarUrl !== undefined ? { avatar_url: avatarUrl || null } : {}),
          },
          { onConflict: "id" }
        );

      if (isSchemaMissingError(profErr)) {
        return NextResponse.json(
          { error: "Database schema migrations are pending.", code: "SCHEMA_PENDING" },
          { status: 503, headers: NO_STORE }
        );
      }
      if (profErr) {
        return NextResponse.json(
          { error: profErr.message },
          { status: 400, headers: NO_STORE }
        );
      }
    }

    if (preferences) {
      const { error: prefsErr } = await ctx.supabase
        .from("user_preferences")
        .upsert(
          {
            user_id: ctx.user.id,
            ...(preferences.preferredQuality !== undefined
              ? { preferred_quality: preferences.preferredQuality }
              : {}),
            ...(preferences.subtitleLanguage !== undefined
              ? { subtitle_language: preferences.subtitleLanguage }
              : {}),
            ...(preferences.subtitleFontSize !== undefined
              ? { subtitle_font_size: preferences.subtitleFontSize }
              : {}),
            ...(preferences.subtitleBgOpacity !== undefined
              ? { subtitle_bg_opacity: preferences.subtitleBgOpacity }
              : {}),
            ...(preferences.autoplayNext !== undefined
              ? { autoplay_next: preferences.autoplayNext }
              : {}),
            ...(preferences.playbackSpeed !== undefined
              ? { playback_speed: preferences.playbackSpeed }
              : {}),
          },
          { onConflict: "user_id" }
        );

      if (isSchemaMissingError(prefsErr)) {
        return NextResponse.json(
          { error: "Database schema migrations are pending.", code: "SCHEMA_PENDING" },
          { status: 503, headers: NO_STORE }
        );
      }
      if (prefsErr) {
        return NextResponse.json(
          { error: prefsErr.message },
          { status: 400, headers: NO_STORE }
        );
      }
    }

    const updatedCtx = await getServerAuthContext();
    const { data: latestPrefs } = await ctx.supabase
      .from("user_preferences")
      .select("*")
      .eq("user_id", ctx.user.id)
      .maybeSingle();

    return NextResponse.json(
      {
        profile: updatedCtx.profile,
        preferences: mapPreferencesRow(
          (latestPrefs as Record<string, unknown> | null) ?? null
        ),
      },
      { headers: NO_STORE }
    );
  } catch {
    return NextResponse.json(
      { error: "Unable to save profile right now." },
      { status: 500, headers: NO_STORE }
    );
  }
}
