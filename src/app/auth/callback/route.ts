import { NextRequest, NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { sanitizeSafeNextPath } from "@/lib/library/merge";
import { resolvePublicOrigin } from "@/lib/security/request-origin";

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const origin = resolvePublicOrigin(request);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const next = sanitizeSafeNextPath(searchParams.get("next"), "/profile");
  const authError = searchParams.get("error_description") || searchParams.get("error");

  const redirectToSignIn = (message: string) => {
    const signInUrl = new URL("/auth/sign-in", origin);
    signInUrl.searchParams.set("error", message);
    return NextResponse.redirect(signInUrl);
  };

  if (authError) {
    return redirectToSignIn(authError);
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return redirectToSignIn("Supabase authentication is not configured.");
  }

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      return redirectToSignIn(
        "Verification link expired or invalid. Please request a new link."
      );
    }
    return NextResponse.redirect(new URL(next, origin));
  }

  if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });
    if (error) {
      return redirectToSignIn("Verification token expired or invalid.");
    }
    return NextResponse.redirect(new URL(next, origin));
  }

  return NextResponse.redirect(new URL(next, origin));
}
