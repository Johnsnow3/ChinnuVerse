import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  ADMIN_NO_STORE,
  requireAdminApiAccess,
  writeAdminAuditLog,
} from "@/lib/admin/auth";
import { invalidateSiteConfigCache } from "@/lib/site/config";
import { isSchemaMissingError } from "@/lib/library/supabase-repo";

export const dynamic = "force-dynamic";

const createAnnouncementSchema = z.object({
  title: z.string().trim().min(2).max(120),
  body: z.string().trim().min(2).max(500),
  active: z.boolean().default(true),
  startsAt: z.string().nullable().optional(),
  endsAt: z.string().nullable().optional(),
});

const patchAnnouncementSchema = z.object({
  id: z.string().uuid(),
  active: z.boolean().optional(),
  title: z.string().trim().min(2).max(120).optional(),
  body: z.string().trim().min(2).max(500).optional(),
});

export async function GET(request: NextRequest) {
  const auth = await requireAdminApiAccess(request, {
    rateLimitKey: "announcements-list",
    limit: 60,
  });
  if ("error" in auth) return auth.error;

  if (!auth.adminClient) {
    return NextResponse.json(
      { announcements: [], schemaPending: true },
      { headers: ADMIN_NO_STORE }
    );
  }

  const { data, error, status } = await auth.adminClient
    .from("announcements")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(50);

  if (status === 404 || isSchemaMissingError(error)) {
    return NextResponse.json(
      { announcements: [], schemaPending: true },
      { headers: ADMIN_NO_STORE }
    );
  }
  if (error) {
    return NextResponse.json(
      { error: error.message },
      { status: 500, headers: ADMIN_NO_STORE }
    );
  }

  const announcements = (data ?? []).map((row) => ({
    id: String(row.id),
    title: String(row.title),
    body: String(row.body),
    active: Boolean(row.active),
    startsAt: row.starts_at ? String(row.starts_at) : null,
    endsAt: row.ends_at ? String(row.ends_at) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  }));

  return NextResponse.json(
    { announcements, schemaPending: false },
    { headers: ADMIN_NO_STORE }
  );
}

export async function POST(request: NextRequest) {
  const auth = await requireAdminApiAccess(request, {
    rateLimitKey: "announcements-create",
    limit: 20,
  });
  if ("error" in auth) return auth.error;
  if (!auth.adminClient) {
    return NextResponse.json(
      { error: "Service role client required." },
      { status: 503, headers: ADMIN_NO_STORE }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400, headers: ADMIN_NO_STORE });
  }

  const parsed = createAnnouncementSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid announcement payload." },
      { status: 400, headers: ADMIN_NO_STORE }
    );
  }

  const d = parsed.data;
  const { data, error, status } = await auth.adminClient
    .from("announcements")
    .insert({
      title: d.title,
      body: d.body,
      active: d.active,
      starts_at: d.startsAt || null,
      ends_at: d.endsAt || null,
      created_by: auth.user.id,
    })
    .select("id")
    .single();

  if (status === 404 || isSchemaMissingError(error)) {
    return NextResponse.json(
      { error: "Database schema migrations are pending.", code: "SCHEMA_PENDING" },
      { status: 503, headers: ADMIN_NO_STORE }
    );
  }
  if (error || !data) {
    return NextResponse.json(
      { error: error?.message || "Failed to create announcement." },
      { status: 400, headers: ADMIN_NO_STORE }
    );
  }

  invalidateSiteConfigCache();
  await writeAdminAuditLog({
    actorUserId: auth.user.id,
    action: "create_announcement",
    targetType: "announcements",
    targetId: String(data.id),
    safeMetadata: { title: d.title, active: d.active },
    adminClient: auth.adminClient,
  });

  return NextResponse.json({ ok: true, id: data.id }, { headers: ADMIN_NO_STORE });
}

export async function PATCH(request: NextRequest) {
  const auth = await requireAdminApiAccess(request, {
    rateLimitKey: "announcements-update",
    limit: 30,
  });
  if ("error" in auth) return auth.error;
  if (!auth.adminClient) {
    return NextResponse.json(
      { error: "Service role client required." },
      { status: 503, headers: ADMIN_NO_STORE }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400, headers: ADMIN_NO_STORE });
  }

  const parsed = patchAnnouncementSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid announcement update payload." },
      { status: 400, headers: ADMIN_NO_STORE }
    );
  }

  const d = parsed.data;
  const patch: Record<string, unknown> = {};
  if (d.active !== undefined) patch.active = d.active;
  if (d.title !== undefined) patch.title = d.title;
  if (d.body !== undefined) patch.body = d.body;

  const { error } = await auth.adminClient
    .from("announcements")
    .update(patch)
    .eq("id", d.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400, headers: ADMIN_NO_STORE });
  }

  invalidateSiteConfigCache();
  await writeAdminAuditLog({
    actorUserId: auth.user.id,
    action: "update_announcement",
    targetType: "announcements",
    targetId: d.id,
    safeMetadata: patch,
    adminClient: auth.adminClient,
  });

  return NextResponse.json({ ok: true }, { headers: ADMIN_NO_STORE });
}

export async function DELETE(request: NextRequest) {
  const auth = await requireAdminApiAccess(request, {
    rateLimitKey: "announcements-delete",
    limit: 20,
  });
  if ("error" in auth) return auth.error;
  if (!auth.adminClient) {
    return NextResponse.json(
      { error: "Service role client required." },
      { status: 503, headers: ADMIN_NO_STORE }
    );
  }

  const id = request.nextUrl.searchParams.get("id");
  if (!id || !z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "Invalid announcement id." }, { status: 400, headers: ADMIN_NO_STORE });
  }

  const { error } = await auth.adminClient
    .from("announcements")
    .delete()
    .eq("id", id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400, headers: ADMIN_NO_STORE });
  }

  invalidateSiteConfigCache();
  await writeAdminAuditLog({
    actorUserId: auth.user.id,
    action: "delete_announcement",
    targetType: "announcements",
    targetId: id,
    adminClient: auth.adminClient,
  });

  return NextResponse.json({ ok: true }, { headers: ADMIN_NO_STORE });
}
