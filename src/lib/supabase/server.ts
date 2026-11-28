import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { getAdminBootstrapEmails, getResolvedSupabaseConfig } from "@/lib/env";
import type { UserProfileSummary, UserRole } from "@/types/library";

/**
 * Creates a request-scoped Supabase SSR client (uses anon key + user cookies).
 * Respects all Postgres RLS policies.
 */
export async function createSupabaseServerClient(): Promise<SupabaseClient | null> {
  const cfg = getResolvedSupabaseConfig();
  if (!cfg.configured) return null;

  const cookieStore = await cookies();
  return createServerClient(cfg.url, cfg.anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Server Component renders cannot mutate response cookies; middleware refreshes tokens.
        }
      },
    },
  });
}

/**
 * Server-only privileged Supabase client using SUPABASE_SERVICE_ROLE_KEY.
 * NEVER import this in client modules or expose its client to the browser.
 */
export function createSupabaseAdminClient(): SupabaseClient | null {
  if (typeof window !== "undefined") {
    throw new Error("createSupabaseAdminClient() is server-only.");
  }
  const url = (
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    ""
  ).trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

  if (!url || !serviceKey) return null;

  return createClient(url, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

/**
 * Server-only controlled bootstrap for initial admins via ADMIN_BOOTSTRAP_EMAILS.
 * Requires verified email AND matches env allowlist. Never trusts client role input.
 */
async function maybeBootstrapAdminRole(user: User): Promise<UserRole | null> {
  const allowlist = getAdminBootstrapEmails();
  const email = user.email?.toLowerCase();
  if (!email || !user.email_confirmed_at || !allowlist.includes(email)) {
    return null;
  }

  const admin = createSupabaseAdminClient();
  if (!admin) return null;

  try {
    const { data: existing } = await admin
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .maybeSingle();

    if (existing?.role === "admin") return "admin";

    const { error: upsertErr } = await admin
      .from("user_roles")
      .upsert(
        {
          user_id: user.id,
          role: "admin",
          updated_by: user.id,
        },
        { onConflict: "user_id" }
      );

    if (!upsertErr) {
      await admin.from("admin_audit_log").insert({
        actor_user_id: user.id,
        action: "bootstrap_admin_role",
        target_type: "user_roles",
        target_id: user.id,
        safe_metadata: { source: "ADMIN_BOOTSTRAP_EMAILS" },
      });
      return "admin";
    }
  } catch {
    // Graceful no-op if schema hasn't been applied yet
  }
  return null;
}

export async function getServerAuthContext(): Promise<{
  configured: boolean;
  supabase: SupabaseClient | null;
  user: User | null;
  profile: UserProfileSummary | null;
  role: UserRole;
  isAdmin: boolean;
}> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return {
      configured: false,
      supabase: null,
      user: null,
      profile: null,
      role: "user",
      isAdmin: false,
    };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      configured: true,
      supabase,
      user: null,
      profile: null,
      role: "user",
      isAdmin: false,
    };
  }

  let role: UserRole = "user";
  let displayName =
    (user.user_metadata?.display_name as string | undefined)?.trim() ||
    user.email?.split("@")[0] ||
    "Member";
  let avatarUrl: string | null =
    (user.user_metadata?.avatar_url as string | undefined)?.trim() || null;

  try {
    const [{ data: profileRow }, { data: roleRow }] = await Promise.all([
      supabase
        .from("profiles")
        .select("display_name, avatar_url, created_at")
        .eq("id", user.id)
        .maybeSingle(),
      supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id)
        .maybeSingle(),
    ]);

    if (profileRow?.display_name) displayName = profileRow.display_name;
    if (profileRow?.avatar_url) avatarUrl = profileRow.avatar_url;
    if (roleRow?.role === "admin") role = "admin";
  } catch {
    // Graceful fallback if migrations are pending
  }

  if (role !== "admin") {
    const bootstrapped = await maybeBootstrapAdminRole(user);
    if (bootstrapped === "admin") role = "admin";
  }

  return {
    configured: true,
    supabase,
    user,
    role,
    isAdmin: role === "admin",
    profile: {
      id: user.id,
      email: user.email ?? null,
      displayName,
      avatarUrl,
      emailConfirmed: Boolean(user.email_confirmed_at),
      role,
    },
  };
}
