import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  ADMIN_NO_STORE,
  requireAdminApiAccess,
  writeAdminAuditLog,
} from "@/lib/admin/auth";
import { isSchemaMissingError } from "@/lib/library/supabase-repo";
import type { AdminUserRecord } from "@/types/admin";

export const dynamic = "force-dynamic";

const userActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("set_role"),
    targetUserId: z.string().uuid(),
    role: z.enum(["user", "admin"]),
  }),
  z.object({
    action: z.literal("set_ban"),
    targetUserId: z.string().uuid(),
    banned: z.boolean(),
  }),
]);

export async function GET(request: NextRequest) {
  const auth = await requireAdminApiAccess(request, {
    rateLimitKey: "users-list",
    limit: 60,
  });
  if ("error" in auth) return auth.error;

  if (!auth.adminClient) {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY is required for admin user listing." },
      { status: 503, headers: ADMIN_NO_STORE }
    );
  }

  const q = (request.nextUrl.searchParams.get("q") || "").trim().toLowerCase();
  const roleFilter = request.nextUrl.searchParams.get("role") || "all";

  const [listRes, profilesRes, rolesRes] = await Promise.all([
    auth.adminClient.auth.admin.listUsers({ page: 1, perPage: 200 }),
    auth.adminClient.from("profiles").select("id, display_name"),
    auth.adminClient.from("user_roles").select("user_id, role"),
  ]);

  if (listRes.error) {
    return NextResponse.json(
      { error: listRes.error.message },
      { status: 500, headers: ADMIN_NO_STORE }
    );
  }

  const schemaPending =
    rolesRes.status === 404 || isSchemaMissingError(rolesRes.error);

  const profileMap = new Map<string, string>();
  for (const row of profilesRes.data ?? []) {
    if (row.id && row.display_name) {
      profileMap.set(String(row.id), String(row.display_name));
    }
  }

  const roleMap = new Map<string, "user" | "admin">();
  for (const row of rolesRes.data ?? []) {
    if (row.user_id) {
      roleMap.set(
        String(row.user_id),
        row.role === "admin" ? "admin" : "user"
      );
    }
  }

  let users: AdminUserRecord[] = (listRes.data?.users ?? []).map((u) => ({
    id: u.id,
    email: u.email ?? null,
    displayName:
      profileMap.get(u.id) ||
      (typeof u.user_metadata?.display_name === "string"
        ? u.user_metadata.display_name
        : "") ||
      u.email?.split("@")[0] ||
      "Member",
    role: roleMap.get(u.id) ?? (u.id === auth.user.id ? "admin" : "user"),
    emailConfirmed: Boolean(u.email_confirmed_at),
    bannedUntil:
      typeof (u as { banned_until?: string | null }).banned_until === "string"
        ? (u as { banned_until?: string | null }).banned_until ?? null
        : null,
    lastSignInAt: u.last_sign_in_at ?? null,
    createdAt: u.created_at,
  }));

  if (roleFilter === "admin" || roleFilter === "user") {
    users = users.filter((u) => u.role === roleFilter);
  }
  if (q) {
    users = users.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        (u.email || "").toLowerCase().includes(q) ||
        u.id.toLowerCase().includes(q)
    );
  }

  return NextResponse.json(
    { users, schemaPending, currentAdminId: auth.user.id },
    { headers: ADMIN_NO_STORE }
  );
}

export async function PATCH(request: NextRequest) {
  const auth = await requireAdminApiAccess(request, {
    rateLimitKey: "users-mutate",
    limit: 20,
  });
  if ("error" in auth) return auth.error;

  if (!auth.adminClient) {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY is required for admin mutations." },
      { status: 503, headers: ADMIN_NO_STORE }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body." },
      { status: 400, headers: ADMIN_NO_STORE }
    );
  }

  const parsed = userActionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid admin user action payload." },
      { status: 400, headers: ADMIN_NO_STORE }
    );
  }

  const payload = parsed.data;

  // Guard 1: Cannot demote or suspend own active session
  if (
    payload.targetUserId === auth.user.id &&
    ((payload.action === "set_role" && payload.role !== "admin") ||
      (payload.action === "set_ban" && payload.banned))
  ) {
    return NextResponse.json(
      { error: "You cannot demote or suspend your own active admin account." },
      { status: 400, headers: ADMIN_NO_STORE }
    );
  }

  if (payload.action === "set_role") {
    const { data: adminRows, error: countErr } = await auth.adminClient
      .from("user_roles")
      .select("user_id")
      .eq("role", "admin");

    if (countErr && (isSchemaMissingError(countErr) || countErr.message.includes("table"))) {
      return NextResponse.json(
        { error: "Database schema migrations are pending.", code: "SCHEMA_PENDING" },
        { status: 503, headers: ADMIN_NO_STORE }
      );
    }

    if (
      payload.role === "user" &&
      (adminRows ?? []).filter((r) => r.user_id !== payload.targetUserId).length === 0
    ) {
      return NextResponse.json(
        { error: "At least one administrator must remain on the platform." },
        { status: 400, headers: ADMIN_NO_STORE }
      );
    }

    const { error: upsertErr } = await auth.adminClient
      .from("user_roles")
      .upsert(
        {
          user_id: payload.targetUserId,
          role: payload.role,
          updated_by: auth.user.id,
        },
        { onConflict: "user_id" }
      );

    if (upsertErr) {
      return NextResponse.json(
        { error: upsertErr.message },
        { status: 400, headers: ADMIN_NO_STORE }
      );
    }

    await writeAdminAuditLog({
      actorUserId: auth.user.id,
      action: "set_user_role",
      targetType: "user_roles",
      targetId: payload.targetUserId,
      safeMetadata: { newRole: payload.role },
      adminClient: auth.adminClient,
    });

    return NextResponse.json({ ok: true }, { headers: ADMIN_NO_STORE });
  }

  // set_ban action via Supabase Auth Admin API
  const { error: banErr } = await auth.adminClient.auth.admin.updateUserById(
    payload.targetUserId,
    {
      ban_duration: payload.banned ? "87600h" : "none",
    }
  );

  if (banErr) {
    return NextResponse.json(
      { error: banErr.message },
      { status: 400, headers: ADMIN_NO_STORE }
    );
  }

  await writeAdminAuditLog({
    actorUserId: auth.user.id,
    action: payload.banned ? "suspend_user" : "restore_user",
    targetType: "auth.users",
    targetId: payload.targetUserId,
    safeMetadata: { suspended: payload.banned },
    adminClient: auth.adminClient,
  });

  return NextResponse.json({ ok: true }, { headers: ADMIN_NO_STORE });
}
