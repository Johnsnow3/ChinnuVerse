import { NextRequest, NextResponse } from "next/server";
import { ADMIN_NO_STORE, requireAdminApiAccess } from "@/lib/admin/auth";
import { isSchemaMissingError } from "@/lib/library/supabase-repo";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireAdminApiAccess(request, {
    rateLimitKey: "audit-get",
    limit: 60,
  });
  if ("error" in auth) return auth.error;

  if (!auth.adminClient) {
    return NextResponse.json(
      { logs: [], schemaPending: true },
      { headers: ADMIN_NO_STORE }
    );
  }

  const sp = request.nextUrl.searchParams;
  const action = (sp.get("action") || "").trim();
  const targetType = (sp.get("targetType") || "").trim();
  const q = (sp.get("q") || "").trim().toLowerCase();
  const format = sp.get("format");

  let query = auth.adminClient
    .from("admin_audit_log")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(150);

  if (action) query = query.eq("action", action);
  if (targetType) query = query.eq("target_type", targetType);

  const { data, error, status } = await query;

  if (status === 404 || isSchemaMissingError(error)) {
    return NextResponse.json(
      { logs: [], schemaPending: true },
      { headers: ADMIN_NO_STORE }
    );
  }
  if (error) {
    return NextResponse.json(
      { error: error.message },
      { status: 500, headers: ADMIN_NO_STORE }
    );
  }

  let logs = (data ?? []).map((row) => ({
    id: String(row.id),
    actorUserId: row.actor_user_id ? String(row.actor_user_id) : null,
    action: String(row.action),
    targetType: String(row.target_type),
    targetId: row.target_id ? String(row.target_id) : null,
    safeMetadata: (row.safe_metadata as Record<string, unknown>) ?? {},
    createdAt: String(row.created_at),
  }));

  if (q) {
    logs = logs.filter(
      (l) =>
        l.action.toLowerCase().includes(q) ||
        l.targetType.toLowerCase().includes(q) ||
        (l.targetId || "").toLowerCase().includes(q) ||
        JSON.stringify(l.safeMetadata).toLowerCase().includes(q)
    );
  }

  if (format === "json") {
    return new NextResponse(
      JSON.stringify({ exportedAt: new Date().toISOString(), logs }, null, 2),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": 'attachment; filename="chinnuverse-audit-log.json"',
          ...ADMIN_NO_STORE,
        },
      }
    );
  }

  return NextResponse.json(
    { logs, schemaPending: false },
    { headers: ADMIN_NO_STORE }
  );
}
