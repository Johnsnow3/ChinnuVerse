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

const collectionItemSchema = z.object({
  providerKey: z.enum(["moviebox", "jsmoviebox"]),
  subjectId: z.string().trim().min(1).max(80),
  detailPath: z.string().trim().max(180).nullable().optional(),
  mediaType: z.enum(["movie", "series", "unknown"]),
  titleSnapshot: z.string().trim().min(1).max(240),
  posterSnapshot: z.string().trim().max(500).nullable().optional(),
  displayOrder: z.coerce.number().int().min(0).max(500).default(0),
});

const createCollectionSchema = z.object({
  title: z.string().trim().min(2).max(120),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9-]+$/, "Slug must contain lowercase letters, numbers, or hyphens."),
  description: z.string().trim().max(400).nullable().optional(),
  posterUrl: z.string().trim().max(500).nullable().optional(),
  isFeatured: z.boolean().default(false),
  displayOrder: z.coerce.number().int().min(0).max(1000).default(0),
  published: z.boolean().default(true),
  items: z.array(collectionItemSchema).max(40).default([]),
});

const patchCollectionSchema = z.object({
  id: z.string().uuid(),
  title: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(400).nullable().optional(),
  isFeatured: z.boolean().optional(),
  displayOrder: z.coerce.number().int().min(0).max(1000).optional(),
  published: z.boolean().optional(),
  items: z.array(collectionItemSchema).max(40).optional(),
});

export async function GET(request: NextRequest) {
  const auth = await requireAdminApiAccess(request, {
    rateLimitKey: "collections-list",
    limit: 60,
  });
  if ("error" in auth) return auth.error;

  if (!auth.adminClient) {
    return NextResponse.json(
      { collections: [], schemaPending: true },
      { headers: ADMIN_NO_STORE }
    );
  }

  const { data, error, status } = await auth.adminClient
    .from("collections")
    .select("*, collection_items(*)")
    .order("display_order", { ascending: true })
    .limit(50);

  if (status === 404 || isSchemaMissingError(error)) {
    return NextResponse.json(
      { collections: [], schemaPending: true },
      { headers: ADMIN_NO_STORE }
    );
  }
  if (error) {
    return NextResponse.json(
      { error: error.message },
      { status: 500, headers: ADMIN_NO_STORE }
    );
  }

  const collections = (data ?? []).map((c) => {
    const rawItems = Array.isArray(c.collection_items)
      ? (c.collection_items as Array<Record<string, unknown>>)
      : [];
    return {
      id: String(c.id),
      title: String(c.title),
      slug: String(c.slug),
      description: c.description ? String(c.description) : null,
      posterUrl: c.poster_url ? String(c.poster_url) : null,
      isFeatured: Boolean(c.is_featured),
      displayOrder: Number(c.display_order ?? 0),
      publishedAt: c.published_at ? String(c.published_at) : null,
      createdAt: String(c.created_at),
      updatedAt: String(c.updated_at),
      items: rawItems
        .sort((a, b) => Number(a.display_order ?? 0) - Number(b.display_order ?? 0))
        .map((i) => ({
          id: String(i.id),
          collectionId: String(i.collection_id),
          providerKey: i.provider_key === "jsmoviebox" ? "jsmoviebox" : "moviebox",
          subjectId: String(i.subject_id),
          detailPath: i.detail_path ? String(i.detail_path) : null,
          mediaType:
            i.media_type === "movie" || i.media_type === "series"
              ? i.media_type
              : "unknown",
          titleSnapshot: String(i.title_snapshot),
          posterSnapshot: i.poster_snapshot ? String(i.poster_snapshot) : null,
          displayOrder: Number(i.display_order ?? 0),
        })),
    };
  });

  return NextResponse.json(
    { collections, schemaPending: false },
    { headers: ADMIN_NO_STORE }
  );
}

export async function POST(request: NextRequest) {
  const auth = await requireAdminApiAccess(request, {
    rateLimitKey: "collections-create",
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

  const parsed = createCollectionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid collection payload." },
      { status: 400, headers: ADMIN_NO_STORE }
    );
  }

  const d = parsed.data;
  const { data: created, error, status } = await auth.adminClient
    .from("collections")
    .insert({
      title: d.title,
      slug: d.slug,
      description: d.description ?? null,
      poster_url: d.posterUrl ?? null,
      created_by: auth.user.id,
      is_featured: d.isFeatured,
      display_order: d.displayOrder,
      published_at: d.published ? new Date().toISOString() : null,
    })
    .select("id")
    .single();

  if (status === 404 || isSchemaMissingError(error)) {
    return NextResponse.json(
      { error: "Database schema migrations are pending.", code: "SCHEMA_PENDING" },
      { status: 503, headers: ADMIN_NO_STORE }
    );
  }
  if (error || !created) {
    return NextResponse.json(
      { error: error?.message || "Failed to create collection." },
      { status: 400, headers: ADMIN_NO_STORE }
    );
  }

  if (d.items.length > 0) {
    await auth.adminClient.from("collection_items").insert(
      d.items.map((item, idx) => ({
        collection_id: created.id,
        provider_key: item.providerKey,
        subject_id: item.subjectId,
        detail_path: item.detailPath ?? null,
        media_type: item.mediaType,
        title_snapshot: item.titleSnapshot,
        poster_snapshot: item.posterSnapshot ?? null,
        display_order: item.displayOrder ?? idx,
      }))
    );
  }

  invalidateSiteConfigCache();
  await writeAdminAuditLog({
    actorUserId: auth.user.id,
    action: "create_collection",
    targetType: "collections",
    targetId: String(created.id),
    safeMetadata: { slug: d.slug, title: d.title, itemCount: d.items.length },
    adminClient: auth.adminClient,
  });

  return NextResponse.json({ ok: true, id: created.id }, { headers: ADMIN_NO_STORE });
}

export async function PATCH(request: NextRequest) {
  const auth = await requireAdminApiAccess(request, {
    rateLimitKey: "collections-update",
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

  const parsed = patchCollectionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid collection update payload." },
      { status: 400, headers: ADMIN_NO_STORE }
    );
  }

  const d = parsed.data;
  const updateFields: Record<string, unknown> = {};
  if (d.title !== undefined) updateFields.title = d.title;
  if (d.description !== undefined) updateFields.description = d.description;
  if (d.isFeatured !== undefined) updateFields.is_featured = d.isFeatured;
  if (d.displayOrder !== undefined) updateFields.display_order = d.displayOrder;
  if (d.published !== undefined) {
    updateFields.published_at = d.published ? new Date().toISOString() : null;
  }

  if (Object.keys(updateFields).length > 0) {
    const { error } = await auth.adminClient
      .from("collections")
      .update(updateFields)
      .eq("id", d.id);
    if (error) {
      return NextResponse.json(
        { error: error.message },
        { status: 400, headers: ADMIN_NO_STORE }
      );
    }
  }

  if (d.items !== undefined) {
    await auth.adminClient
      .from("collection_items")
      .delete()
      .eq("collection_id", d.id);
    if (d.items.length > 0) {
      await auth.adminClient.from("collection_items").insert(
        d.items.map((item, idx) => ({
          collection_id: d.id,
          provider_key: item.providerKey,
          subject_id: item.subjectId,
          detail_path: item.detailPath ?? null,
          media_type: item.mediaType,
          title_snapshot: item.titleSnapshot,
          poster_snapshot: item.posterSnapshot ?? null,
          display_order: item.displayOrder ?? idx,
        }))
      );
    }
  }

  invalidateSiteConfigCache();
  await writeAdminAuditLog({
    actorUserId: auth.user.id,
    action: "update_collection",
    targetType: "collections",
    targetId: d.id,
    safeMetadata: { fields: Object.keys(updateFields), updatedItems: Boolean(d.items) },
    adminClient: auth.adminClient,
  });

  return NextResponse.json({ ok: true }, { headers: ADMIN_NO_STORE });
}

export async function DELETE(request: NextRequest) {
  const auth = await requireAdminApiAccess(request, {
    rateLimitKey: "collections-delete",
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
    return NextResponse.json({ error: "Invalid collection id." }, { status: 400, headers: ADMIN_NO_STORE });
  }

  const { error } = await auth.adminClient
    .from("collections")
    .delete()
    .eq("id", id);

  if (error) {
    return NextResponse.json(
      { error: error.message },
      { status: 400, headers: ADMIN_NO_STORE }
    );
  }

  invalidateSiteConfigCache();
  await writeAdminAuditLog({
    actorUserId: auth.user.id,
    action: "delete_collection",
    targetType: "collections",
    targetId: id,
    adminClient: auth.adminClient,
  });

  return NextResponse.json({ ok: true }, { headers: ADMIN_NO_STORE });
}
