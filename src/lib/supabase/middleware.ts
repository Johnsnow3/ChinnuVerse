import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { resolvePublicOrigin } from "@/lib/security/request-origin";

export async function updateSupabaseSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const url = (
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    ""
  ).trim();
  const anonKey = (
    process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    ""
  ).trim();

  const isAdminRoute = request.nextUrl.pathname.startsWith("/admin");

  if (!url || !anonKey) {
    if (isAdminRoute) {
      const origin = resolvePublicOrigin(request);
      const signInUrl = new URL("/auth/sign-in", origin);
      signInUrl.searchParams.set("next", request.nextUrl.pathname);
      return NextResponse.redirect(signInUrl);
    }
    return response;
  }

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        );
      },
    },
  });

  // Refresh session cookies if expired; never block guest browsing on transient auth failure.
  let user: {
    id: string;
    email?: string | null;
    email_confirmed_at?: string | null;
  } | null = null;
  try {
    const { data } = await supabase.auth.getUser();
    user = data.user;
  } catch {
    user = null;
  }

  if (isAdminRoute) {
    const origin = resolvePublicOrigin(request);
    if (!user) {
      const signInUrl = new URL("/auth/sign-in", origin);
      signInUrl.searchParams.set("next", request.nextUrl.pathname);
      return NextResponse.redirect(signInUrl);
    }

    const bootstrapEmails = (process.env.ADMIN_BOOTSTRAP_EMAILS || "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
    const isBootstrapCandidate =
      Boolean(user.email_confirmed_at) &&
      Boolean(user.email && bootstrapEmails.includes(user.email.toLowerCase()));

    if (!isBootstrapCandidate) {
      try {
        const { data: roleRow } = await supabase
          .from("user_roles")
          .select("role")
          .eq("user_id", user.id)
          .maybeSingle();

        if (roleRow?.role !== "admin") {
          return NextResponse.redirect(new URL("/", origin));
        }
      } catch {
        return NextResponse.redirect(new URL("/", origin));
      }
    }
  }

  return response;
}
