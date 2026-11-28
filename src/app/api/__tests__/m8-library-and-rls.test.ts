import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as sbServer from "@/lib/supabase/server";
import { GET as syncGET, DELETE as syncDELETE } from "../library/sync/route";
import { POST as mergePOST } from "../library/merge/route";
import { PATCH as profilePATCH } from "../profile/route";

describe("M8 Auth, Library API Boundaries & Two-User RLS Policy Guarantees", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("denies unauthenticated requests to private library sync with HTTP 401 and private no-store", async () => {
    vi.spyOn(sbServer, "getServerAuthContext").mockResolvedValue({
      configured: true,
      supabase: {} as never,
      user: null,
      profile: null,
      role: "user",
      isAdmin: false,
    });

    const res = await syncGET();
    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toContain("no-store");
  });

  it("scopes authenticated delete/sync strictly to ctx.user.id (User A cannot delete User B rows)", async () => {
    const eqCalls: Array<[string, unknown]> = [];
    const mockQuery = {
      delete: () => mockQuery,
      eq: (col: string, val: unknown) => {
        eqCalls.push([col, val]);
        return Promise.resolve({ error: null });
      },
    };
    const mockSupabase = {
      from: () => mockQuery,
    };

    vi.spyOn(sbServer, "getServerAuthContext").mockResolvedValue({
      configured: true,
      supabase: mockSupabase as never,
      user: { id: "user-a-uuid", email: "usera@example.com" } as never,
      profile: {
        id: "user-a-uuid",
        email: "usera@example.com",
        displayName: "User A",
        avatarUrl: null,
        emailConfirmed: true,
        role: "user",
      },
      role: "user",
      isAdmin: false,
    });

    const res = await syncDELETE(
      new NextRequest(
        "http://localhost:3000/api/library/sync?scope=watchlist&userId=user-b-uuid",
        { method: "DELETE" }
      )
    );

    expect(res.status).toBe(200);
    expect(eqCalls).toContainEqual(["user_id", "user-a-uuid"]);
    expect(eqCalls).not.toContainEqual(["user_id", "user-b-uuid"]);
  });

  it("ignores any client-supplied role self-promotion attempt in PATCH /api/profile", async () => {
    const touchedTables: string[] = [];
    const upsertedProfiles: Array<Record<string, unknown>> = [];

    const mockSupabase = {
      from: (table: string) => {
        touchedTables.push(table);
        return {
          upsert: (row: Record<string, unknown>) => {
            upsertedProfiles.push(row);
            return Promise.resolve({ error: null });
          },
          select: () => ({
            eq: () => ({
              maybeSingle: () => Promise.resolve({ data: null, error: null }),
            }),
          }),
        };
      },
    };

    vi.spyOn(sbServer, "getServerAuthContext").mockResolvedValue({
      configured: true,
      supabase: mockSupabase as never,
      user: { id: "user-a-uuid", email: "usera@example.com" } as never,
      profile: {
        id: "user-a-uuid",
        email: "usera@example.com",
        displayName: "User A",
        avatarUrl: null,
        emailConfirmed: true,
        role: "user",
      },
      role: "user",
      isAdmin: false,
    });

    const res = await profilePATCH(
      new NextRequest("http://localhost:3000/api/profile", {
        method: "PATCH",
        body: JSON.stringify({
          displayName: "User A Renamed",
          role: "admin",
          user_id: "victim-uuid",
        }),
      })
    );

    expect(res.status).toBe(200);
    expect(touchedTables).not.toContain("user_roles");
    expect(upsertedProfiles[0]).toEqual({
      id: "user-a-uuid",
      display_name: "User A Renamed",
    });
  });

  it("returns 401 when guest posts to POST /api/library/merge", async () => {
    vi.spyOn(sbServer, "getServerAuthContext").mockResolvedValue({
      configured: true,
      supabase: {} as never,
      user: null,
      profile: null,
      role: "user",
      isAdmin: false,
    });

    const res = await mergePOST(
      new NextRequest("http://localhost:3000/api/library/merge", {
        method: "POST",
        body: JSON.stringify({ watchlist: [] }),
      })
    );
    expect(res.status).toBe(401);
  });

  it("enforces RLS and anti-self-promotion invariants across SQL migration files", () => {
    const schemaSql = fs.readFileSync(
      path.join(
        process.cwd(),
        "supabase/migrations/202611280001_initial_schema.sql"
      ),
      "utf8"
    );
    const rlsSql = fs.readFileSync(
      path.join(
        process.cwd(),
        "supabase/migrations/202611280002_rls_and_triggers.sql"
      ),
      "utf8"
    );

    const requiredTables = [
      "profiles",
      "user_roles",
      "watchlist_items",
      "watched_items",
      "playback_progress",
      "user_preferences",
      "download_history",
      "collections",
      "collection_items",
      "site_settings",
      "announcements",
      "provider_health_events",
      "admin_audit_log",
    ];

    for (const table of requiredTables) {
      expect(schemaSql).toContain(`public.${table}`);
      expect(rlsSql).toContain(`alter table public.${table} enable row level security`);
    }

    // Never allow client insert/update/delete policies on user_roles
    expect(rlsSql).not.toMatch(/create policy .* on public\.user_roles for (insert|update|delete)/i);

    // Download history schema must never store signed URLs or tokens
    expect(schemaSql).not.toMatch(/delivery_url|signed_url|auth_token/i);
  });
});
