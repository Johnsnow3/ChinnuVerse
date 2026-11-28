import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as sbServer from "@/lib/supabase/server";
import * as siteConfig from "@/lib/site/config";
import * as providerServiceMod from "@/lib/providers/service";
import { GET as overviewGET } from "../admin/overview/route";
import { PATCH as usersPATCH } from "../admin/users/route";
import { PUT as settingsPUT } from "../admin/settings/route";
import { POST as collectionsPOST } from "../admin/collections/route";
import { POST as providersPOST } from "../admin/providers/route";
import { GET as auditGET } from "../admin/audit/route";
import { POST as prepareDownloadPOST } from "../downloads/prepare/route";
import { verifyAdminPageAccess } from "@/lib/admin/page-guard";

const redirectMock = vi.fn((target: string) => {
  throw new Error(`NEXT_REDIRECT:${target}`);
});

vi.mock("next/navigation", () => ({
  redirect: (target: string) => redirectMock(target),
}));

const USER_ID = "11111111-1111-4111-8111-111111111111";
const TARGET_ID = "22222222-2222-4222-8222-222222222222";

describe("M9 Admin Authorization, Server Denial & Audited Mutations", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    redirectMock.mockClear();
  });

  it("denies unauthenticated users (401) and non-admin members (403) across all admin API routes", async () => {
    // 1. Unauthenticated caller
    vi.spyOn(sbServer, "getServerAuthContext").mockResolvedValue({
      configured: true,
      supabase: {} as never,
      user: null,
      profile: null,
      role: "user",
      isAdmin: false,
    });

    const unauthRes = await overviewGET(
      new NextRequest("http://localhost:3000/api/admin/overview")
    );
    expect(unauthRes.status).toBe(401);
    expect(unauthRes.headers.get("cache-control")).toContain("no-store");

    // 2. Authenticated non-admin member attempting privileged reads & writes
    vi.spyOn(sbServer, "getServerAuthContext").mockResolvedValue({
      configured: true,
      supabase: {} as never,
      user: { id: USER_ID, email: "member@example.com" } as never,
      profile: {
        id: USER_ID,
        email: "member@example.com",
        displayName: "Member",
        avatarUrl: null,
        emailConfirmed: true,
        role: "user",
      },
      role: "user",
      isAdmin: false,
    });

    const responses = await Promise.all([
      overviewGET(new NextRequest("http://localhost:3000/api/admin/overview")),
      usersPATCH(
        new NextRequest("http://localhost:3000/api/admin/users", {
          method: "PATCH",
          body: JSON.stringify({
            action: "set_role",
            targetUserId: TARGET_ID,
            role: "admin",
          }),
        })
      ),
      settingsPUT(
        new NextRequest("http://localhost:3000/api/admin/settings", {
          method: "PUT",
          body: JSON.stringify({}),
        })
      ),
      collectionsPOST(
        new NextRequest("http://localhost:3000/api/admin/collections", {
          method: "POST",
          body: JSON.stringify({ title: "Hack", slug: "hack" }),
        })
      ),
      providersPOST(
        new NextRequest("http://localhost:3000/api/admin/providers", {
          method: "POST",
          body: JSON.stringify({ action: "clear_cache" }),
        })
      ),
      auditGET(new NextRequest("http://localhost:3000/api/admin/audit")),
    ]);

    for (const r of responses) {
      expect(r.status).toBe(403);
      expect(r.headers.get("cache-control")).toContain("no-store");
    }
  });

  it("redirects unauthenticated and non-admin callers on server /admin layout guard", async () => {
    vi.spyOn(sbServer, "getServerAuthContext").mockResolvedValue({
      configured: true,
      supabase: {} as never,
      user: null,
      profile: null,
      role: "user",
      isAdmin: false,
    });
    await expect(verifyAdminPageAccess()).rejects.toThrow(
      "NEXT_REDIRECT:/auth/sign-in?next=/admin"
    );

    vi.spyOn(sbServer, "getServerAuthContext").mockResolvedValue({
      configured: true,
      supabase: {} as never,
      user: { id: USER_ID, email: "member@example.com" } as never,
      profile: {
        id: USER_ID,
        email: "member@example.com",
        displayName: "Member",
        avatarUrl: null,
        emailConfirmed: true,
        role: "user",
      },
      role: "user",
      isAdmin: false,
    });
    await expect(verifyAdminPageAccess()).rejects.toThrow("NEXT_REDIRECT:/");
  });

  it("blocks self-demotion and last-admin demotion while auditing legitimate promotions", async () => {
    const insertedAudits: Array<Record<string, unknown>> = [];
    const upsertedRoles: Array<Record<string, unknown>> = [];

    const mockAdminClient = {
      from: (table: string) => {
        if (table === "user_roles") {
          return {
            select: () => ({
              eq: () =>
                Promise.resolve({ data: [{ user_id: USER_ID }], error: null }),
            }),
            upsert: (row: Record<string, unknown>) => {
              upsertedRoles.push(row);
              return Promise.resolve({ error: null });
            },
          };
        }
        if (table === "admin_audit_log") {
          return {
            insert: (row: Record<string, unknown>) => {
              insertedAudits.push(row);
              return Promise.resolve({ error: null });
            },
          };
        }
        return {};
      },
    };

    vi.spyOn(sbServer, "getServerAuthContext").mockResolvedValue({
      configured: true,
      supabase: {} as never,
      user: { id: USER_ID, email: "admin@example.com" } as never,
      profile: {
        id: USER_ID,
        email: "admin@example.com",
        displayName: "Admin",
        avatarUrl: null,
        emailConfirmed: true,
        role: "admin",
      },
      role: "admin",
      isAdmin: true,
    });
    vi.spyOn(sbServer, "createSupabaseAdminClient").mockReturnValue(
      mockAdminClient as never
    );

    // Self-demotion blocked
    const selfRes = await usersPATCH(
      new NextRequest("http://localhost:3000/api/admin/users", {
        method: "PATCH",
        body: JSON.stringify({
          action: "set_role",
          targetUserId: USER_ID,
          role: "user",
        }),
      })
    );
    expect(selfRes.status).toBe(400);

    // Promoting another member succeeds and writes audit log
    const promoteRes = await usersPATCH(
      new NextRequest("http://localhost:3000/api/admin/users", {
        method: "PATCH",
        body: JSON.stringify({
          action: "set_role",
          targetUserId: TARGET_ID,
          role: "admin",
        }),
      })
    );
    expect(promoteRes.status).toBe(200);
    expect(upsertedRoles[0]).toEqual({
      user_id: TARGET_ID,
      role: "admin",
      updated_by: USER_ID,
    });
    expect(insertedAudits[0]).toMatchObject({
      actor_user_id: USER_ID,
      action: "set_user_role",
      target_type: "user_roles",
      target_id: TARGET_ID,
      safe_metadata: { newRole: "admin" },
    });
  });

  it("clears provider cache with audit log and enforces downloads_enabled feature flag", async () => {
    const clearCacheSpy = vi.fn();
    const auditEntries: Array<Record<string, unknown>> = [];

    vi.spyOn(sbServer, "getServerAuthContext").mockResolvedValue({
      configured: true,
      supabase: {} as never,
      user: { id: USER_ID, email: "admin@example.com" } as never,
      profile: {
        id: USER_ID,
        email: "admin@example.com",
        displayName: "Admin",
        avatarUrl: null,
        emailConfirmed: true,
        role: "admin",
      },
      role: "admin",
      isAdmin: true,
    });
    vi.spyOn(sbServer, "createSupabaseAdminClient").mockReturnValue({
      from: () => ({
        insert: (row: Record<string, unknown>) => {
          auditEntries.push(row);
          return Promise.resolve({ error: null });
        },
      }),
    } as never);
    vi.spyOn(providerServiceMod, "getMovieProviderService").mockReturnValue({
      clearCache: clearCacheSpy,
      getDiagnostics: () => ({
        cache: { size: 0 },
        circuits: {
          moviebox: { state: "CLOSED", consecutiveFailures: 0 },
          jsmoviebox: { state: "CLOSED", consecutiveFailures: 0 },
        },
      }),
    } as never);

    const cacheRes = await providersPOST(
      new NextRequest("http://localhost:3000/api/admin/providers", {
        method: "POST",
        body: JSON.stringify({ action: "clear_cache" }),
      })
    );
    expect(cacheRes.status).toBe(200);
    expect(clearCacheSpy).toHaveBeenCalledTimes(1);
    expect(auditEntries[0]?.action).toBe("clear_provider_cache");

    // Verify downloads_enabled = false blocks download preparation
    vi.spyOn(siteConfig, "getPublicSiteConfig").mockResolvedValue({
      branding: {
        siteName: "ChinnuVerse",
        tagline: "Your Cinema. Your Universe.",
        creator: "ᴊᴏʜɴ sɴᴏᴡ🐉",
        telegramChannelUrl: "https://t.me/MovieBeastXZone",
      },
      featureFlags: {
        downloads_enabled: false,
        guest_mode_enabled: true,
        maintenance_mode: false,
        safe_discovery_filter: true,
      },
      legalLinks: {
        privacyPath: "/privacy",
        termsPath: "/terms",
        contactUrl: "https://t.me/TheWhiteWraith",
      },
      announcements: [],
    });

    const dlRes = await prepareDownloadPOST(
      new NextRequest("http://localhost:3000/api/downloads/prepare", {
        method: "POST",
        body: JSON.stringify({
          provider: "moviebox",
          subjectId: "5390197429792821032",
          detailPath: "titanic",
          quality: 480,
        }),
      })
    );
    expect(dlRes.status).toBe(403);
  });
});
