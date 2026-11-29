import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  computeHealthState,
  DEFAULT_PRIMARY_PROVIDER,
  DEFAULT_SECONDARY_PROVIDER,
  getProviderPrioritySettings,
  invalidateProviderPriorityCache,
  ProviderPriorityValidationError,
  recordProviderProbeResult,
  resetProviderPriorityStateForTest,
  swapProviderPriority,
  updateProviderPriority,
  validateProviderPriorityPair,
} from "../priority-settings";

function createFakeAdminDb(options?: {
  initialPrimary?: string;
  initialSecondary?: string;
  failSave?: boolean;
}) {
  let settingsRow: Record<string, unknown> | null = options?.initialPrimary
    ? {
        id: "default",
        primary_provider: options.initialPrimary,
        secondary_provider:
          options.initialSecondary ??
          (options.initialPrimary === "jsmoviebox" ? "moviebox" : "jsmoviebox"),
        updated_at: "2026-11-29T00:00:00.000Z",
        updated_by: "admin-1",
      }
    : null;

  const healthRows = new Map<string, Record<string, unknown>>();
  const auditLogs: Array<Record<string, unknown>> = [];

  const client = {
    from: (table: string) => {
      if (table === "api_provider_settings") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: settingsRow,
                error: null,
                status: 200,
              }),
            }),
          }),
          upsert: (payload: Record<string, unknown>) => ({
            select: () => ({
              single: async () => {
                if (options?.failSave) {
                  return {
                    data: null,
                    error: { message: "simulated DB write error" },
                    status: 500,
                  };
                }
                settingsRow = {
                  ...payload,
                  updated_at: "2026-11-29T04:00:00.000Z",
                };
                return { data: settingsRow, error: null, status: 200 };
              },
            }),
          }),
        };
      }

      if (table === "api_provider_health") {
        return {
          select: () => ({
            eq: (_col: string, val: string) => ({
              maybeSingle: async () => ({
                data: healthRows.get(val) ?? null,
                error: null,
              }),
            }),
          }),
          upsert: async (payload: Record<string, unknown>) => {
            healthRows.set(String(payload.provider_key), payload);
            return { error: null };
          },
        };
      }

      if (table === "admin_audit_log") {
        return {
          insert: async (row: Record<string, unknown>) => {
            auditLogs.push(row);
            return { error: null };
          },
        };
      }

      throw new Error(`Unexpected table: ${table}`);
    },
  };

  return {
    client: client as unknown as SupabaseClient,
    getSettingsRow: () => settingsRow,
    getAuditLogs: () => auditLogs,
    getHealthRows: () => healthRows,
  };
}

describe("Provider Priority Settings Store & Health State", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetProviderPriorityStateForTest();
  });

  it("defaults to JSMovieBox as Primary and MovieBox as Secondary when unconfigured", async () => {
    const res = await getProviderPrioritySettings();
    expect(res.primaryProvider).toBe(DEFAULT_PRIMARY_PROVIDER);
    expect(res.primaryProvider).toBe("jsmoviebox");
    expect(res.secondaryProvider).toBe(DEFAULT_SECONDARY_PROVIDER);
    expect(res.secondaryProvider).toBe("moviebox");
    expect(res.source).toBe("default");
  });

  it("validates priority pairs strictly and rejects duplicate or unknown identifiers", () => {
    expect(
      validateProviderPriorityPair({ primaryProvider: "moviebox" })
    ).toEqual({
      primaryProvider: "moviebox",
      secondaryProvider: "jsmoviebox",
    });

    expect(() =>
      validateProviderPriorityPair({
        primaryProvider: "moviebox",
        secondaryProvider: "moviebox",
      })
    ).toThrowError(ProviderPriorityValidationError);

    expect(() =>
      validateProviderPriorityPair({
        primaryProvider: "invalid_api",
      })
    ).toThrowError(/Unsupported primary provider/i);

    expect(() =>
      validateProviderPriorityPair({
        primaryProvider: "jsmoviebox",
        secondaryProvider: "evil_api",
      })
    ).toThrowError(/Unsupported secondary provider/i);
  });

  it("persists priority changes cleanly, writes audit trail, and survives cache invalidation", async () => {
    const db = createFakeAdminDb({
      initialPrimary: "jsmoviebox",
      initialSecondary: "moviebox",
    });
    const onApplied = vi.fn();

    const updated = await updateProviderPriority({
      primaryProvider: "moviebox",
      actorUserId: "admin-1",
      actorEmail: "admin@chinnuverse.test",
      adminClient: db.client,
      onApplied,
    });

    expect(updated.primaryProvider).toBe("moviebox");
    expect(updated.secondaryProvider).toBe("jsmoviebox");
    expect(updated.source).toBe("database");
    expect(onApplied).toHaveBeenCalledTimes(1);

    invalidateProviderPriorityCache();
    const reloaded = await getProviderPrioritySettings({ client: db.client });
    expect(reloaded.primaryProvider).toBe("moviebox");
    expect(reloaded.secondaryProvider).toBe("jsmoviebox");

    const swapped = await swapProviderPriority({
      actorUserId: "admin-1",
      actorEmail: "admin@chinnuverse.test",
      adminClient: db.client,
      onApplied,
    });
    expect(swapped.primaryProvider).toBe("jsmoviebox");
    expect(swapped.secondaryProvider).toBe("moviebox");
    expect(onApplied).toHaveBeenCalledTimes(2);

    const audits = db.getAuditLogs();
    expect(audits.length).toBe(2);
    expect(audits[0]).toMatchObject({
      actor_user_id: "admin-1",
      action: "update_provider_priority",
      safe_metadata: {
        previousPrimary: "jsmoviebox",
        previousSecondary: "moviebox",
        newPrimary: "moviebox",
        newSecondary: "jsmoviebox",
        result: "success",
      },
    });
    expect(audits[1]).toMatchObject({
      action: "swap_provider_priority",
      safe_metadata: {
        previousPrimary: "moviebox",
        newPrimary: "jsmoviebox",
        result: "success",
      },
    });
  });

  it("does NOT clear cache or alter stored priority if DB persistence fails", async () => {
    const db = createFakeAdminDb({
      initialPrimary: "jsmoviebox",
      initialSecondary: "moviebox",
      failSave: true,
    });
    const onApplied = vi.fn();

    await expect(
      updateProviderPriority({
        primaryProvider: "moviebox",
        actorUserId: "admin-1",
        actorEmail: "admin@chinnuverse.test",
        adminClient: db.client,
        onApplied,
      })
    ).rejects.toMatchObject({ code: "SAVE_FAILED" });

    expect(onApplied).not.toHaveBeenCalled();
    expect(db.getSettingsRow()?.primary_provider).toBe("jsmoviebox");
    expect(db.getAuditLogs()[0]?.action).toBe("update_provider_priority_failed");
  });

  it("separates transient failures (Degraded) from repeated failures (Offline) and preserves lastSuccessfulAt", async () => {
    const db = createFakeAdminDb();

    const okRes = await recordProviderProbeResult(
      {
        provider: "jsmoviebox",
        healthy: true,
        latencyMs: 180,
        statusCode: 200,
        checkedAt: "2026-11-29T01:00:00.000Z",
      },
      { adminClient: db.client }
    );
    expect(okRes.healthStatus).toBe("Online");
    expect(okRes.lastSuccessfulAt).toBe("2026-11-29T01:00:00.000Z");

    const singleFail = await recordProviderProbeResult(
      {
        provider: "jsmoviebox",
        healthy: false,
        latencyMs: 900,
        statusCode: 500,
        checkedAt: "2026-11-29T01:05:00.000Z",
        error: "HTTP 500 from https://secret.internal?token=abc",
      },
      { adminClient: db.client }
    );
    expect(singleFail.healthStatus).toBe("Degraded");
    expect(singleFail.consecutiveFailures).toBe(1);
    expect(singleFail.lastSuccessfulAt).toBe("2026-11-29T01:00:00.000Z");
    expect(singleFail.lastError).not.toContain("secret.internal");

    const repeatedFail = await recordProviderProbeResult(
      {
        provider: "jsmoviebox",
        healthy: false,
        latencyMs: 4500,
        statusCode: 503,
        checkedAt: "2026-11-29T01:06:00.000Z",
        error: "upstream timeout",
      },
      { adminClient: db.client }
    );
    expect(repeatedFail.healthStatus).toBe("Offline");
    expect(repeatedFail.consecutiveFailures).toBe(2);
    expect(repeatedFail.lastSuccessfulAt).toBe("2026-11-29T01:00:00.000Z");

    expect(
      computeHealthState({
        healthy: true,
        latencyMs: 3200,
        statusCode: 200,
        prevConsecutiveFailures: 0,
      })
    ).toEqual({ healthStatus: "Degraded", consecutiveFailures: 0 });

    expect(
      computeHealthState({
        healthy: false,
        statusCode: 429,
        prevConsecutiveFailures: 3,
      })
    ).toEqual({ healthStatus: "Degraded", consecutiveFailures: 4 });
  });
});
