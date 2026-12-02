import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import {
  createSupabaseAdminClient,
  getServerAuthContext,
} from "@/lib/supabase/server";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { sanitizeErrorMessage } from "@/lib/security/url-guard";

export const ADMIN_NO_STORE = {
  "Cache-Control": "private, no-store, max-age=0",
};

export interface VerifiedAdminContext {
  user: User;
  adminClient: SupabaseClient | null;
  userClient: SupabaseClient;
}

/**
 * Strictly verifies admin authentication and server-side DB role lookup.
 * Returns 401 when unauthenticated, 403 when authenticated non-admin,
 * or 429 when rate-limited on mutations. Never trusts client role payloads.
 */
export async function requireAdminApiAccess(
  request?: NextRequest,
  options?: { rateLimitKey?: string; limit?: number }
): Promise<VerifiedAdminContext | { error: NextResponse }> {
  if (request && options?.rateLimitKey) {
    const ip = getClientIp(request);
    const rl = checkRateLimit(
      `admin:${options.rateLimitKey}:${ip}`,
      options.limit ?? 60,
      60_000
    );
    if (!rl.allowed) {
      return {
        error: NextResponse.json(
          { error: "Too many admin requests. Please slow down." },
          { status: 429, headers: ADMIN_NO_STORE }
        ),
      };
    }
  }

  const ctx = await getServerAuthContext();
  if (!ctx.configured || !ctx.supabase) {
    return {
      error: NextResponse.json(
        { error: "Authentication backend is not configured." },
        { status: 503, headers: ADMIN_NO_STORE }
      ),
    };
  }

  if (!ctx.user) {
    return {
      error: NextResponse.json(
        { error: "Authentication required." },
        { status: 401, headers: ADMIN_NO_STORE }
      ),
    };
  }

  if (!ctx.isAdmin || ctx.role !== "admin") {
    return {
      error: NextResponse.json(
        { error: "Forbidden: administrator privileges required." },
        { status: 403, headers: ADMIN_NO_STORE }
      ),
    };
  }

  const adminClient = createSupabaseAdminClient();
  return {
    user: ctx.user,
    adminClient,
    userClient: ctx.supabase,
  };
}

const REDACTED_KEYS = new Set([
  "password",
  "token",
  "secret",
  "key",
  "service_role",
  "cookie",
  "authorization",
  "signed_url",
  "deliveryurl",
]);

function scrubSafeMetadata(
  raw: Record<string, unknown>
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    const lower = k.toLowerCase();
    if (Array.from(REDACTED_KEYS).some((rk) => lower.includes(rk))) {
      out[k] = "[REDACTED]";
    } else if (typeof v === "string") {
      out[k] = sanitizeErrorMessage(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

/**
 * Writes an append-only audit entry to admin_audit_log using server service_role.
 * Graceful no-op if schema migrations are still pending.
 */
export async function writeAdminAuditLog(params: {
  actorUserId: string;
  action: string;
  targetType: string;
  targetId?: string | null;
  safeMetadata?: Record<string, unknown>;
  adminClient?: SupabaseClient | null;
}): Promise<boolean> {
  const client = params.adminClient ?? createSupabaseAdminClient();
  if (!client) return false;

  try {
    const { error } = await client.from("admin_audit_log").insert({
      actor_user_id: params.actorUserId,
      action: params.action,
      target_type: params.targetType,
      target_id: params.targetId ?? null,
      safe_metadata: scrubSafeMetadata(params.safeMetadata ?? {}),
    });
    return !error;
  } catch {
    return false;
  }
}

/**
 * Safely determines whether the active HTTP request is authenticated as an admin.
 * Returns false gracefully for anonymous users or outside Next request scopes.
 */
export async function isCurrentRequestAdmin(): Promise<boolean> {
  try {
    const ctx = await getServerAuthContext();
    return Boolean(ctx.configured && ctx.isAdmin);
  } catch {
    return false;
  }
}
