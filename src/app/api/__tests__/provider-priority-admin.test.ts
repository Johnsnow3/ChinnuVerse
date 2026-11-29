import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as sbServer from "@/lib/supabase/server";
import * as providerServiceMod from "@/lib/providers/service";
import { resetProviderPriorityStateForTest } from "@/lib/providers/priority-settings";
import {
  GET as providerSettingsGET,
  PUT as providerSettingsPUT,
} from "../admin/provider-settings/route";
import { POST as swapPriorityPOST } from "../admin/providers/swap-priority/route";
import { POST as singleHealthPOST } from "../admin/providers/[provider]/health/route";
import { GET as legacyProvidersGET } from "../admin/providers/route";

const ADMIN_ID = "11111111-1111-4111-8111-111111111111";

function mockAuth(isAdmin: boolean | "unauth") {
  if (isAdmin === "unauth") {
    vi.spyOn(sbServer, "getServerAuthContext").mockResolvedValue({
      configured: true,
      supabase: {} as never,
      user: null,
      profile: null,
      role: "user",
      isAdmin: false,
    });
    return;
  }

  vi.spyOn(sbServer, "getServerAuthContext").mockResolvedValue({
    configured: true,
    supabase: {} as never,
    user: {
      id: ADMIN_ID,
      email: isAdmin ? "admin@chinnuverse.test" : "member@chinnuverse.test",
    } as never,
    profile: {
      id: ADMIN_ID,
      email: isAdmin ? "admin@chinnuverse.test" : "member@chinnuverse.test",
      displayName: isAdmin ? "Admin" : "Member",
      avatarUrl: null,
      emailConfirmed: true,
      role: isAdmin ? "admin" : "user",
    },
    role: isAdmin ? "admin" : "user",
    isAdmin,
  });
}

function makeFakeSupabase(options?: { failUpdate?: boolean }) {
  let storedRow: Record<string, unknown> = {
    id: "default",
    primary_provider: "jsmoviebox",
    secondary_provider: "moviebox",
    updated_at: "2026-11-29T00:00:00.000Z",
    updated_by: null,
  };
  const audits: Array<Record<string, unknown>> = [];
  const healthMap = new Map<string, Record<string, unknown>>();

  const client = {
    auth: {
      admin: {
        getUserById: async (uid: string) => ({
          data: { user: { id: uid, email: "admin@chinnuverse.test" } },
          error: null,
        }),
      },
    },
    from: (table: string) => {
      if (table === "api_provider_settings") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: storedRow,
                error: null,
                status: 200,
              }),
            }),
          }),
          upsert: (payload: Record<string, unknown>) => ({
            select: () => ({
              single: async () => {
                if (options?.failUpdate) {
                  return {
                    data: null,
                    error: { message: "db update failure" },
                    status: 500,
                  };
                }
                storedRow = {
                  ...payload,
                  updated_at: "2026-11-29T05:00:00.000Z",
                };
                return { data: storedRow, error: null, status: 200 };
              },
            }),
          }),
        };
      }
      if (table === "api_provider_health") {
        return {
          select: () => {
            const listAll = Promise.resolve({
              data: Array.from(healthMap.values()),
              error: null,
            });
            return Object.assign(listAll, {
              eq: (_col: string, key: string) => ({
                maybeSingle: async () => ({
                  data: healthMap.get(key) ?? null,
                  error: null,
                }),
              }),
            });
          },
          upsert: async (payload: Record<string, unknown>) => {
            healthMap.set(String(payload.provider_key), payload);
            return { error: null };
          },
        };
      }
      if (table === "admin_audit_log") {
        return {
          insert: async (row: Record<string, unknown>) => {
            audits.push(row);
            return { error: null };
          },
        };
      }
      throw new Error(`Unexpected table ${table}`);
    },
  };

  return {
    client: client as never,
    getStoredRow: () => storedRow,
    getAudits: () => audits,
  };
}

describe("Admin API Provider Priority Endpoints & Security", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetProviderPriorityStateForTest();
  });

  it("blocks unauthenticated (401) and non-admin (403) access to all priority/health endpoints", async () => {
    mockAuth("unauth");
    const r1 = await providerSettingsGET(
      new NextRequest("http://localhost:3000/api/admin/provider-settings")
    );
    expect(r1.status).toBe(401);
    expect(r1.headers.get("cache-control")).toContain("no-store");

    mockAuth(false);
    const forbiddenResponses = await Promise.all([
      providerSettingsGET(
        new NextRequest("http://localhost:3000/api/admin/provider-settings")
      ),
      providerSettingsPUT(
        new NextRequest("http://localhost:3000/api/admin/provider-settings", {
          method: "PUT",
          body: JSON.stringify({ primaryProvider: "moviebox" }),
        })
      ),
      swapPriorityPOST(
        new NextRequest(
          "http://localhost:3000/api/admin/providers/swap-priority",
          { method: "POST" }
        )
      ),
      singleHealthPOST(
        new NextRequest(
          "http://localhost:3000/api/admin/providers/jsmoviebox/health",
          { method: "POST" }
        ),
        { params: Promise.resolve({ provider: "jsmoviebox" }) }
      ),
    ]);
    for (const r of forbiddenResponses) {
      expect(r.status).toBe(403);
    }
  });

  it("returns default JSMovieBox Primary -> MovieBox Secondary via GET and supports valid PUT & swap", async () => {
    mockAuth(true);
    const fakeDb = makeFakeSupabase();
    vi.spyOn(sbServer, "createSupabaseAdminClient").mockReturnValue(fakeDb.client);

    const clearCacheSpy = vi.fn();
    vi.spyOn(providerServiceMod, "getMovieProviderService").mockReturnValue({
      clearCache: clearCacheSpy,
      probeProviders: vi.fn(),
      probeProvider: vi.fn().mockResolvedValue({
        provider: "moviebox",
        healthy: true,
        latencyMs: 95,
        statusCode: 200,
        checkedAt: "2026-11-29T05:10:00.000Z",
      }),
      getDiagnostics: () => ({
        cache: { size: 4 },
        circuits: {
          moviebox: { state: "closed", consecutiveFailures: 0, cooldownRemainingMs: 0 },
          jsmoviebox: { state: "closed", consecutiveFailures: 0, cooldownRemainingMs: 0 },
        },
      }),
    } as never);

    const getRes = await providerSettingsGET(
      new NextRequest("http://localhost:3000/api/admin/provider-settings")
    );
    expect(getRes.status).toBe(200);
    const getBody = await getRes.json();
    expect(getBody.primaryProvider).toBe("jsmoviebox");
    expect(getBody.secondaryProvider).toBe("moviebox");
    expect(getBody.providers[0].id).toBe("jsmoviebox");
    expect(getBody.providers[0].role).toBe("Primary");
    expect(getBody.providers[1].id).toBe("moviebox");
    expect(getBody.providers[1].role).toBe("Secondary");

    // Promote MovieBox to Primary via PUT
    const putRes = await providerSettingsPUT(
      new NextRequest("http://localhost:3000/api/admin/provider-settings", {
        method: "PUT",
        body: JSON.stringify({
          primaryProvider: "moviebox",
          secondaryProvider: "jsmoviebox",
        }),
      })
    );
    expect(putRes.status).toBe(200);
    const putBody = await putRes.json();
    expect(putBody.primaryProvider).toBe("moviebox");
    expect(putBody.secondaryProvider).toBe("jsmoviebox");
    expect(clearCacheSpy).toHaveBeenCalledTimes(1);
    expect(fakeDb.getStoredRow().primary_provider).toBe("moviebox");
    expect(fakeDb.getAudits()[0]?.action).toBe("update_provider_priority");

    // Verify legacy /api/admin/providers endpoints summary reflects updated priority
    const legacyRes = await legacyProvidersGET(
      new NextRequest("http://localhost:3000/api/admin/providers")
    );
    const legacyBody = await legacyRes.json();
    expect(legacyBody.endpoints.primaryHost).toBe("https://movieboxapi.vercel.app");
    expect(legacyBody.endpoints.fallbackHost).toBe("https://jsmovieboxapi.vercel.app");

    // Swap back to JSMovieBox via POST swap-priority
    const swapRes = await swapPriorityPOST(
      new NextRequest(
        "http://localhost:3000/api/admin/providers/swap-priority",
        { method: "POST" }
      )
    );
    expect(swapRes.status).toBe(200);
    const swapBody = await swapRes.json();
    expect(swapBody.primaryProvider).toBe("jsmoviebox");
    expect(swapBody.secondaryProvider).toBe("moviebox");
    expect(clearCacheSpy).toHaveBeenCalledTimes(2);

    // Trigger per-provider health check
    const healthRes = await singleHealthPOST(
      new NextRequest(
        "http://localhost:3000/api/admin/providers/moviebox/health",
        { method: "POST" }
      ),
      { params: Promise.resolve({ provider: "moviebox" }) }
    );
    expect(healthRes.status).toBe(200);
    const healthBody = await healthRes.json();
    expect(healthBody.probe.healthy).toBe(true);
  });

  it("rejects duplicate providers, unknown provider IDs, and arbitrary baseUrl injection with 400", async () => {
    mockAuth(true);
    const fakeDb = makeFakeSupabase();
    vi.spyOn(sbServer, "createSupabaseAdminClient").mockReturnValue(fakeDb.client);

    const badPayloads = [
      { primaryProvider: "moviebox", secondaryProvider: "moviebox" },
      { primaryProvider: "unknown_provider" },
      { primaryProvider: "jsmoviebox", baseUrl: "https://evil.attacker" },
      {},
    ];

    for (const payload of badPayloads) {
      const res = await providerSettingsPUT(
        new NextRequest("http://localhost:3000/api/admin/provider-settings", {
          method: "PUT",
          body: JSON.stringify(payload),
        })
      );
      expect(res.status).toBe(400);
    }

    const badHealthRes = await singleHealthPOST(
      new NextRequest(
        "http://localhost:3000/api/admin/providers/attacker/health",
        { method: "POST" }
      ),
      { params: Promise.resolve({ provider: "attacker" }) }
    );
    expect(badHealthRes.status).toBe(400);
  });

  it("returns 500 without changing stored priority when DB update fails", async () => {
    mockAuth(true);
    const fakeDb = makeFakeSupabase({ failUpdate: true });
    vi.spyOn(sbServer, "createSupabaseAdminClient").mockReturnValue(fakeDb.client);
    const clearCacheSpy = vi.fn();
    vi.spyOn(providerServiceMod, "getMovieProviderService").mockReturnValue({
      clearCache: clearCacheSpy,
      getDiagnostics: () => ({
        cache: { size: 2 },
        circuits: {
          moviebox: { state: "closed", consecutiveFailures: 0, cooldownRemainingMs: 0 },
          jsmoviebox: { state: "closed", consecutiveFailures: 0, cooldownRemainingMs: 0 },
        },
      }),
    } as never);

    const failRes = await providerSettingsPUT(
      new NextRequest("http://localhost:3000/api/admin/provider-settings", {
        method: "PUT",
        body: JSON.stringify({ primaryProvider: "moviebox" }),
      })
    );
    expect(failRes.status).toBe(500);
    expect(clearCacheSpy).not.toHaveBeenCalled();
    expect(fakeDb.getStoredRow().primary_provider).toBe("jsmoviebox");
  });
});
