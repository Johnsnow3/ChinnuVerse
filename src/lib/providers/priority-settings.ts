import type { SupabaseClient } from "@supabase/supabase-js";
import { writeAdminAuditLog } from "@/lib/admin/auth";
import { getServerEnv } from "@/lib/env";
import { isSchemaMissingError } from "@/lib/library/supabase-repo";
import type { CircuitSnapshot } from "@/lib/providers/circuit-breaker";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import type {
  ApiProviderCardInfo,
  ApiProviderHealthRecord,
  ApiProviderPrioritySettings,
  ProviderHealthState,
} from "@/types/admin";
import type { ProviderKey } from "@/types/media";
import type { ProviderHealthStatus } from "@/types/provider";

export const SUPPORTED_PROVIDERS: readonly ProviderKey[] = [
  "jsmoviebox",
  "moviebox",
] as const;

export const DEFAULT_PRIMARY_PROVIDER: ProviderKey = "jsmoviebox";
export const DEFAULT_SECONDARY_PROVIDER: ProviderKey = "moviebox";

const PRIORITY_CACHE_TTL_MS = 10_000;

export interface ProviderMetadataEntry {
  id: ProviderKey;
  name: string;
  baseUrl: string;
}

export class ProviderPriorityValidationError extends Error {
  constructor(
    message: string,
    public readonly code:
      | "INVALID_PROVIDER"
      | "DUPLICATE_PROVIDER"
      | "SCHEMA_PENDING"
      | "DB_UNAVAILABLE"
      | "SAVE_FAILED" = "INVALID_PROVIDER"
  ) {
    super(message);
    this.name = "ProviderPriorityValidationError";
  }
}

export function isSupportedProvider(value: unknown): value is ProviderKey {
  return value === "moviebox" || value === "jsmoviebox";
}

export function getOtherProvider(provider: ProviderKey): ProviderKey {
  return provider === "jsmoviebox" ? "moviebox" : "jsmoviebox";
}

export function getProviderCatalogMetadata(): Record<
  ProviderKey,
  ProviderMetadataEntry
> {
  const env = getServerEnv();
  return {
    jsmoviebox: {
      id: "jsmoviebox",
      name: "JSMovieBox API",
      baseUrl: new URL(env.JSMOVIEBOX_API_BASE_URL).origin,
    },
    moviebox: {
      id: "moviebox",
      name: "MovieBox API",
      baseUrl: new URL(env.MOVIEBOX_API_BASE_URL).origin,
    },
  };
}

export function validateProviderPriorityPair(input: {
  primaryProvider: unknown;
  secondaryProvider?: unknown;
}): { primaryProvider: ProviderKey; secondaryProvider: ProviderKey } {
  if (!isSupportedProvider(input.primaryProvider)) {
    throw new ProviderPriorityValidationError(
      "Unsupported primary provider identifier. Must be 'jsmoviebox' or 'moviebox'.",
      "INVALID_PROVIDER"
    );
  }

  const expectedSecondary = getOtherProvider(input.primaryProvider);

  if (
    input.secondaryProvider !== undefined &&
    input.secondaryProvider !== null
  ) {
    if (!isSupportedProvider(input.secondaryProvider)) {
      throw new ProviderPriorityValidationError(
        "Unsupported secondary provider identifier. Must be 'jsmoviebox' or 'moviebox'.",
        "INVALID_PROVIDER"
      );
    }
    if (input.secondaryProvider === input.primaryProvider) {
      throw new ProviderPriorityValidationError(
        "Primary and secondary providers must be distinct.",
        "DUPLICATE_PROVIDER"
      );
    }
    return {
      primaryProvider: input.primaryProvider,
      secondaryProvider: input.secondaryProvider,
    };
  }

  return {
    primaryProvider: input.primaryProvider,
    secondaryProvider: expectedSecondary,
  };
}

let cachedPrioritySettings: {
  value: ApiProviderPrioritySettings;
  expiresAt: number;
} | null = null;

function createEmptyHealthRecord(provider: ProviderKey): ApiProviderHealthRecord {
  return {
    provider,
    healthStatus: "Unknown",
    lastCheckedAt: null,
    lastSuccessfulAt: null,
    latencyMs: null,
    statusCode: null,
    consecutiveFailures: 0,
    lastError: null,
  };
}

const inMemoryHealth: Record<ProviderKey, ApiProviderHealthRecord> = {
  jsmoviebox: createEmptyHealthRecord("jsmoviebox"),
  moviebox: createEmptyHealthRecord("moviebox"),
};

export function invalidateProviderPriorityCache(): void {
  cachedPrioritySettings = null;
}

export function resetProviderPriorityStateForTest(): void {
  cachedPrioritySettings = null;
  inMemoryHealth.jsmoviebox = createEmptyHealthRecord("jsmoviebox");
  inMemoryHealth.moviebox = createEmptyHealthRecord("moviebox");
}

function getDefaultPrioritySettings(): ApiProviderPrioritySettings {
  return {
    primaryProvider: DEFAULT_PRIMARY_PROVIDER,
    secondaryProvider: DEFAULT_SECONDARY_PROVIDER,
    updatedAt: null,
    updatedBy: null,
    source: "default",
  };
}

function resolveDbClient(override?: SupabaseClient | null): SupabaseClient | null {
  if (override !== undefined) return override;
  if (process.env.VITEST) return null;
  return createSupabaseAdminClient();
}

export async function getProviderPrioritySettings(options?: {
  client?: SupabaseClient | null;
  forceRefresh?: boolean;
}): Promise<ApiProviderPrioritySettings> {
  const now = Date.now();
  if (
    !options?.forceRefresh &&
    !options?.client &&
    cachedPrioritySettings &&
    now < cachedPrioritySettings.expiresAt
  ) {
    return cachedPrioritySettings.value;
  }

  const client = resolveDbClient(options?.client);
  if (!client) {
    return getDefaultPrioritySettings();
  }

  try {
    const { data, error, status } = await client
      .from("api_provider_settings")
      .select("id, primary_provider, secondary_provider, updated_at, updated_by")
      .eq("id", "default")
      .maybeSingle();

    if (error || status === 404 || !data) {
      return getDefaultPrioritySettings();
    }

    const row = data as Record<string, unknown>;
    if (
      !isSupportedProvider(row.primary_provider) ||
      !isSupportedProvider(row.secondary_provider) ||
      row.primary_provider === row.secondary_provider
    ) {
      return getDefaultPrioritySettings();
    }

    const resolved: ApiProviderPrioritySettings = {
      primaryProvider: row.primary_provider,
      secondaryProvider: row.secondary_provider,
      updatedAt: row.updated_at ? String(row.updated_at) : null,
      updatedBy: row.updated_by ? String(row.updated_by) : null,
      source: "database",
    };

    if (!options?.client) {
      cachedPrioritySettings = {
        value: resolved,
        expiresAt: now + PRIORITY_CACHE_TTL_MS,
      };
    }

    return resolved;
  } catch {
    return getDefaultPrioritySettings();
  }
}

export async function updateProviderPriority(params: {
  primaryProvider: unknown;
  secondaryProvider?: unknown;
  actorUserId: string;
  actorEmail?: string | null;
  adminClient?: SupabaseClient | null;
  auditAction?: "update_provider_priority" | "swap_provider_priority";
  onApplied?: () => void;
}): Promise<ApiProviderPrioritySettings> {
  const pair = validateProviderPriorityPair({
    primaryProvider: params.primaryProvider,
    secondaryProvider: params.secondaryProvider,
  });

  const client = params.adminClient ?? createSupabaseAdminClient();
  if (!client) {
    throw new ProviderPriorityValidationError(
      "Database service client is not configured.",
      "DB_UNAVAILABLE"
    );
  }

  const previous = await getProviderPrioritySettings({
    client,
    forceRefresh: true,
  });

  const { data, error, status } = await client
    .from("api_provider_settings")
    .upsert(
      {
        id: "default",
        primary_provider: pair.primaryProvider,
        secondary_provider: pair.secondaryProvider,
        updated_by: params.actorUserId,
      },
      { onConflict: "id" }
    )
    .select("id, primary_provider, secondary_provider, updated_at, updated_by")
    .single();

  if (status === 404 || isSchemaMissingError(error)) {
    throw new ProviderPriorityValidationError(
      "Provider settings table has not been migrated yet.",
      "SCHEMA_PENDING"
    );
  }

  if (error || !data) {
    await writeAdminAuditLog({
      actorUserId: params.actorUserId,
      action: `${params.auditAction ?? "update_provider_priority"}_failed`,
      targetType: "api_provider_settings",
      targetId: "default",
      safeMetadata: {
        previousPrimary: previous.primaryProvider,
        previousSecondary: previous.secondaryProvider,
        attemptedPrimary: pair.primaryProvider,
        attemptedSecondary: pair.secondaryProvider,
        actorEmail: params.actorEmail ?? null,
        result: "failed",
      },
      adminClient: client,
    });
    throw new ProviderPriorityValidationError(
      error?.message || "Failed to save provider priority settings.",
      "SAVE_FAILED"
    );
  }

  const row = data as Record<string, unknown>;
  const updated: ApiProviderPrioritySettings = {
    primaryProvider: pair.primaryProvider,
    secondaryProvider: pair.secondaryProvider,
    updatedAt: row.updated_at ? String(row.updated_at) : new Date().toISOString(),
    updatedBy: row.updated_by ? String(row.updated_by) : params.actorUserId,
    updatedByEmail: params.actorEmail ?? null,
    source: "database",
  };

  cachedPrioritySettings = {
    value: updated,
    expiresAt: Date.now() + PRIORITY_CACHE_TTL_MS,
  };
  params.onApplied?.();

  await writeAdminAuditLog({
    actorUserId: params.actorUserId,
    action: params.auditAction ?? "update_provider_priority",
    targetType: "api_provider_settings",
    targetId: "default",
    safeMetadata: {
      previousPrimary: previous.primaryProvider,
      previousSecondary: previous.secondaryProvider,
      newPrimary: updated.primaryProvider,
      newSecondary: updated.secondaryProvider,
      actorEmail: params.actorEmail ?? null,
      result: "success",
    },
    adminClient: client,
  });

  return updated;
}

export async function swapProviderPriority(params: {
  actorUserId: string;
  actorEmail?: string | null;
  adminClient?: SupabaseClient | null;
  onApplied?: () => void;
}): Promise<ApiProviderPrioritySettings> {
  const current = await getProviderPrioritySettings({
    client: params.adminClient,
    forceRefresh: true,
  });

  return updateProviderPriority({
    primaryProvider: current.secondaryProvider,
    secondaryProvider: current.primaryProvider,
    actorUserId: params.actorUserId,
    actorEmail: params.actorEmail,
    adminClient: params.adminClient,
    auditAction: "swap_provider_priority",
    onApplied: params.onApplied,
  });
}

function sanitizeHealthError(message?: string | null): string | null {
  if (!message) return null;
  return message
    .replace(/https?:\/\/[^\s]+/gi, "[url]")
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, "Bearer [redacted]")
    .slice(0, 200);
}

function mapDbHealthStatus(raw: unknown): ProviderHealthState {
  if (raw === "online") return "Online";
  if (raw === "degraded") return "Degraded";
  if (raw === "offline") return "Offline";
  return "Unknown";
}

function toDbHealthStatus(state: ProviderHealthState): string {
  return state.toLowerCase();
}

export function computeHealthState(params: {
  healthy: boolean;
  latencyMs?: number;
  statusCode?: number;
  prevConsecutiveFailures: number;
  circuitState?: CircuitSnapshot["state"];
}): { healthStatus: ProviderHealthState; consecutiveFailures: number } {
  if (params.circuitState === "open") {
    return {
      healthStatus: "Offline",
      consecutiveFailures: Math.max(2, params.prevConsecutiveFailures),
    };
  }

  if (params.healthy) {
    const isSlow =
      typeof params.latencyMs === "number" && params.latencyMs > 2500;
    const isHalfOpen = params.circuitState === "half_open";
    return {
      healthStatus: isSlow || isHalfOpen ? "Degraded" : "Online",
      consecutiveFailures: 0,
    };
  }

  const nextFailures = params.prevConsecutiveFailures + 1;
  if (params.statusCode === 429) {
    return {
      healthStatus: "Degraded",
      consecutiveFailures: nextFailures,
    };
  }

  return {
    healthStatus: nextFailures >= 2 ? "Offline" : "Degraded",
    consecutiveFailures: nextFailures,
  };
}

export async function recordProviderProbeResult(
  probe: ProviderHealthStatus,
  options?: {
    circuitState?: CircuitSnapshot["state"];
    adminClient?: SupabaseClient | null;
  }
): Promise<ApiProviderHealthRecord> {
  const prev = inMemoryHealth[probe.provider];
  const { healthStatus, consecutiveFailures } = computeHealthState({
    healthy: probe.healthy,
    latencyMs: probe.latencyMs,
    statusCode: probe.statusCode,
    prevConsecutiveFailures: prev.consecutiveFailures,
    circuitState: options?.circuitState,
  });

  const nextRecord: ApiProviderHealthRecord = {
    provider: probe.provider,
    healthStatus,
    lastCheckedAt: probe.checkedAt,
    lastSuccessfulAt: probe.healthy
      ? probe.checkedAt
      : prev.lastSuccessfulAt,
    latencyMs: probe.latencyMs ?? null,
    statusCode: probe.statusCode ?? null,
    consecutiveFailures,
    lastError: probe.healthy ? null : sanitizeHealthError(probe.error),
  };

  inMemoryHealth[probe.provider] = nextRecord;

  const client = resolveDbClient(options?.adminClient);
  if (client) {
    try {
      const { data: existingRow } = await client
        .from("api_provider_health")
        .select("last_successful_at, consecutive_failures")
        .eq("provider_key", probe.provider)
        .maybeSingle();

      const dbPrevFailures = Number(
        (existingRow as Record<string, unknown> | null)?.consecutive_failures ??
          prev.consecutiveFailures
      );
      const recomputed = computeHealthState({
        healthy: probe.healthy,
        latencyMs: probe.latencyMs,
        statusCode: probe.statusCode,
        prevConsecutiveFailures: Math.max(prev.consecutiveFailures, dbPrevFailures),
        circuitState: options?.circuitState,
      });

      const resolvedLastSuccess = probe.healthy
        ? probe.checkedAt
        : ((existingRow as Record<string, unknown> | null)?.last_successful_at
            ? String(
                (existingRow as Record<string, unknown>).last_successful_at
              )
            : nextRecord.lastSuccessfulAt);

      nextRecord.healthStatus = recomputed.healthStatus;
      nextRecord.consecutiveFailures = recomputed.consecutiveFailures;
      nextRecord.lastSuccessfulAt = resolvedLastSuccess;
      inMemoryHealth[probe.provider] = nextRecord;

      await client.from("api_provider_health").upsert(
        {
          provider_key: probe.provider,
          status: toDbHealthStatus(nextRecord.healthStatus),
          last_checked_at: nextRecord.lastCheckedAt,
          last_successful_at: nextRecord.lastSuccessfulAt,
          latency_ms: nextRecord.latencyMs,
          status_code: nextRecord.statusCode,
          consecutive_failures: nextRecord.consecutiveFailures,
          last_error: nextRecord.lastError,
        },
        { onConflict: "provider_key" }
      );
    } catch {
      // Best-effort health persistence; in-memory record remains intact
    }
  }

  return nextRecord;
}

export async function getAllProviderHealthRecords(params: {
  circuits: Record<ProviderKey, CircuitSnapshot>;
  adminClient?: SupabaseClient | null;
}): Promise<Record<ProviderKey, ApiProviderHealthRecord>> {
  const result: Record<ProviderKey, ApiProviderHealthRecord> = {
    jsmoviebox: { ...inMemoryHealth.jsmoviebox },
    moviebox: { ...inMemoryHealth.moviebox },
  };

  const client = resolveDbClient(params.adminClient);
  if (client) {
    try {
      const { data, error } = await client
        .from("api_provider_health")
        .select("*");
      if (!error && Array.isArray(data)) {
        for (const raw of data as Array<Record<string, unknown>>) {
          if (!isSupportedProvider(raw.provider_key)) continue;
          const dbTime = raw.last_checked_at
            ? Date.parse(String(raw.last_checked_at))
            : 0;
          const memTime = result[raw.provider_key].lastCheckedAt
            ? Date.parse(result[raw.provider_key].lastCheckedAt!)
            : 0;
          if (dbTime >= memTime) {
            result[raw.provider_key] = {
              provider: raw.provider_key,
              healthStatus: mapDbHealthStatus(raw.status),
              lastCheckedAt: raw.last_checked_at
                ? String(raw.last_checked_at)
                : null,
              lastSuccessfulAt: raw.last_successful_at
                ? String(raw.last_successful_at)
                : null,
              latencyMs:
                typeof raw.latency_ms === "number" ? raw.latency_ms : null,
              statusCode:
                typeof raw.status_code === "number" ? raw.status_code : null,
              consecutiveFailures: Number(raw.consecutive_failures ?? 0),
              lastError: raw.last_error ? String(raw.last_error) : null,
            };
          }
        }
      }
    } catch {
      // Fallback to in-memory health
    }
  }

  // Merge live circuit breaker telemetry so open circuits are never misreported as Online
  for (const key of SUPPORTED_PROVIDERS) {
    const circuit = params.circuits[key];
    const current = result[key];
    if (circuit.state === "open") {
      result[key] = {
        ...current,
        healthStatus: "Offline",
        consecutiveFailures: Math.max(
          current.consecutiveFailures,
          circuit.consecutiveFailures
        ),
        lastError: circuit.lastError
          ? sanitizeHealthError(circuit.lastError)
          : current.lastError,
      };
    } else if (circuit.consecutiveFailures > 0 && current.healthStatus === "Online") {
      result[key] = {
        ...current,
        healthStatus: "Degraded",
        consecutiveFailures: Math.max(
          current.consecutiveFailures,
          circuit.consecutiveFailures
        ),
        lastError: circuit.lastError
          ? sanitizeHealthError(circuit.lastError)
          : current.lastError,
      };
    } else if (!current.lastSuccessfulAt && circuit.lastSuccessAt) {
      result[key] = {
        ...current,
        lastSuccessfulAt: circuit.lastSuccessAt,
      };
    }
  }

  return result;
}

export async function buildProviderCards(params: {
  settings: ApiProviderPrioritySettings;
  circuits: Record<ProviderKey, CircuitSnapshot>;
  adminClient?: SupabaseClient | null;
}): Promise<ApiProviderCardInfo[]> {
  const catalog = getProviderCatalogMetadata();
  const healthMap = await getAllProviderHealthRecords({
    circuits: params.circuits,
    adminClient: params.adminClient,
  });

  // Always show Primary first, Secondary second, cleanly ordered
  const orderedIds: ProviderKey[] = [
    params.settings.primaryProvider,
    params.settings.secondaryProvider,
  ];

  return orderedIds.map((id) => {
    const meta = catalog[id];
    const isPrimary = params.settings.primaryProvider === id;
    return {
      id,
      name: meta.name,
      baseUrl: meta.baseUrl,
      role: isPrimary ? "Primary" : "Secondary",
      isPrimary,
      health: healthMap[id],
      circuit: params.circuits[id],
    };
  });
}
