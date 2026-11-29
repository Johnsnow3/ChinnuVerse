"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
  Server,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { Badge, type BadgeVariant } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { useToast } from "@/components/ui/ToastProvider";
import type {
  ApiProviderCardInfo,
  ProviderHealthState,
} from "@/types/admin";
import type { ProviderKey } from "@/types/media";

interface ProviderEventRow {
  id: string;
  requestId: string;
  provider: ProviderKey;
  routeKey: string;
  status: string;
  statusCode?: number;
  latencyMs: number;
  fallbackUsed: boolean;
  error?: string;
  occurredAt: string;
}

interface ProviderManagementPayload {
  primaryProvider: ProviderKey;
  secondaryProvider: ProviderKey;
  updatedAt: string | null;
  updatedBy: string | null;
  updatedByEmail: string | null;
  source: "database" | "default";
  endpoints: {
    primaryHost: string;
    fallbackHost: string;
  };
  providers: ApiProviderCardInfo[];
  diagnostics: {
    cache: { size: number };
    circuits: Record<
      ProviderKey,
      {
        state: string;
        consecutiveFailures: number;
        cooldownRemainingMs: number;
        lastError?: string;
      }
    >;
  };
  recentEvents: ProviderEventRow[];
}

interface PendingPriorityChange {
  mode: "promote" | "swap";
  targetPrimary: ProviderKey;
  targetSecondary: ProviderKey;
}

function getHealthBadgeVariant(status: ProviderHealthState): BadgeVariant {
  switch (status) {
    case "Online":
      return "success";
    case "Degraded":
      return "gold";
    case "Offline":
      return "red";
    default:
      return "neutral";
  }
}

function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return "Never";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "Never";
  return new Date(ms).toLocaleString();
}

function getProviderDisplayName(id: ProviderKey): string {
  return id === "jsmoviebox" ? "JSMovieBox API" : "MovieBox API";
}

function normalizePayload(raw: Record<string, unknown>): ProviderManagementPayload {
  const endpoints = (raw.endpoints as { primaryHost?: string; fallbackHost?: string }) ?? {};
  const diagnostics = raw.diagnostics as ProviderManagementPayload["diagnostics"];
  const primaryProvider: ProviderKey =
    raw.primaryProvider === "moviebox" ? "moviebox" : "jsmoviebox";
  const secondaryProvider: ProviderKey =
    primaryProvider === "jsmoviebox" ? "moviebox" : "jsmoviebox";

  const providers: ApiProviderCardInfo[] = Array.isArray(raw.providers)
    ? (raw.providers as ApiProviderCardInfo[])
    : ([primaryProvider, secondaryProvider] as ProviderKey[]).map((id) => {
        const isPrimary = id === primaryProvider;
        const c = diagnostics.circuits[id];
        const circuitState: "closed" | "open" | "half_open" =
          c?.state?.toLowerCase() === "open"
            ? "open"
            : c?.state?.toLowerCase() === "half_open"
              ? "half_open"
              : "closed";
        return {
          id,
          name: getProviderDisplayName(id),
          baseUrl: isPrimary
            ? endpoints.primaryHost || ""
            : endpoints.fallbackHost || "",
          role: isPrimary ? ("Primary" as const) : ("Secondary" as const),
          isPrimary,
          health: {
            provider: id,
            healthStatus: "Unknown" as const,
            lastCheckedAt: null,
            lastSuccessfulAt: null,
            latencyMs: null,
            statusCode: null,
            consecutiveFailures: c?.consecutiveFailures ?? 0,
            lastError: c?.lastError ?? null,
          },
          circuit: {
            provider: id,
            state: circuitState,
            consecutiveFailures: c?.consecutiveFailures ?? 0,
            cooldownRemainingMs: c?.cooldownRemainingMs ?? 0,
            lastError: c?.lastError,
          },
        };
      });

  return {
    primaryProvider,
    secondaryProvider,
    updatedAt: raw.updatedAt ? String(raw.updatedAt) : null,
    updatedBy: raw.updatedBy ? String(raw.updatedBy) : null,
    updatedByEmail: raw.updatedByEmail ? String(raw.updatedByEmail) : null,
    source: raw.source === "database" ? "database" : "default",
    endpoints: {
      primaryHost: endpoints.primaryHost ?? "",
      fallbackHost: endpoints.fallbackHost ?? "",
    },
    providers,
    diagnostics,
    recentEvents: Array.isArray(raw.recentEvents)
      ? (raw.recentEvents as ProviderEventRow[])
      : [],
  };
}

export default function AdminProvidersPage() {
  const { toast } = useToast();
  const [data, setData] = useState<ProviderManagementPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [checkingAll, setCheckingAll] = useState(false);
  const [checkingProvider, setCheckingProvider] = useState<ProviderKey | null>(
    null
  );
  const [clearingCache, setClearingCache] = useState(false);
  const [savingPriority, setSavingPriority] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lastFailedChange, setLastFailedChange] =
    useState<PendingPriorityChange | null>(null);
  const [confirmChange, setConfirmChange] =
    useState<PendingPriorityChange | null>(null);

  const loadSettings = useCallback(async (withProbe = false) => {
    if (withProbe) setCheckingAll(true);
    else setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch(
        `/api/admin/provider-settings${withProbe ? "?probe=1" : ""}`,
        { cache: "no-store" }
      );
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error || `HTTP ${res.status}`);
      }
      const raw = (await res.json()) as Record<string, unknown>;
      setData(normalizePayload(raw));
    } catch (e) {
      setLoadError(
        e instanceof Error
          ? e.message
          : "Failed to load API provider management settings."
      );
    } finally {
      setLoading(false);
      setCheckingAll(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings(true);
  }, [loadSettings]);

  const executePriorityChange = async (change: PendingPriorityChange) => {
    setSavingPriority(true);
    setSaveError(null);
    setLastFailedChange(null);

    try {
      const res =
        change.mode === "swap"
          ? await fetch("/api/admin/providers/swap-priority", {
              method: "POST",
            })
          : await fetch("/api/admin/provider-settings", {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                primaryProvider: change.targetPrimary,
                secondaryProvider: change.targetSecondary,
              }),
            });

      const json = (await res.json().catch(() => ({}))) as Record<
        string,
        unknown
      > & { error?: string };

      if (!res.ok) {
        throw new Error(json.error || `Save failed with HTTP ${res.status}`);
      }

      setData(normalizePayload(json));
      setConfirmChange(null);
      toast({
        title: `${getProviderDisplayName(change.targetPrimary)} is now Primary`,
        description: `${getProviderDisplayName(change.targetSecondary)} set as Secondary.`,
        tone: "success",
      });
    } catch (e) {
      const message =
        e instanceof Error
          ? e.message
          : "Unable to save provider priority update.";
      setConfirmChange(null);
      setSaveError(message);
      setLastFailedChange(change);
      toast({ title: message, tone: "error" });
    } finally {
      setSavingPriority(false);
    }
  };

  const handleCheckSingleProvider = async (providerId: ProviderKey) => {
    setCheckingProvider(providerId);
    try {
      const res = await fetch(`/api/admin/providers/${providerId}/health`, {
        method: "POST",
      });
      const json = (await res.json().catch(() => ({}))) as Record<
        string,
        unknown
      > & {
        error?: string;
        probe?: { healthy: boolean; latencyMs?: number; error?: string };
      };

      if (!res.ok) {
        throw new Error(json.error || `Health check failed (${res.status})`);
      }

      setData(normalizePayload(json));
      if (json.probe?.healthy) {
        toast({
          title: `${getProviderDisplayName(providerId)} is Online (${json.probe.latencyMs ?? 0}ms).`,
          tone: "success",
        });
      } else {
        toast({
          title: `${getProviderDisplayName(providerId)} probe reported an issue.`,
          tone: "error",
        });
      }
    } catch (e) {
      toast({
        title: e instanceof Error ? e.message : "Health check request failed.",
        tone: "error",
      });
    } finally {
      setCheckingProvider(null);
    }
  };

  const handleClearCache = async () => {
    setClearingCache(true);
    try {
      const res = await fetch("/api/admin/providers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "clear_cache" }),
      });
      if (!res.ok) throw new Error("Failed to clear metadata cache.");
      toast({
        title: "In-memory metadata cache cleared.",
        tone: "success",
      });
      await loadSettings(false);
    } catch (e) {
      toast({
        title: e instanceof Error ? e.message : "Failed to clear cache.",
        tone: "error",
      });
    } finally {
      setClearingCache(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-2xl border border-border bg-charcoal p-12 text-sm text-muted">
        <Loader2 className="h-5 w-5 animate-spin text-cinema-red" />
        Loading API Provider Management & running initial health checks...
      </div>
    );
  }

  if (loadError && !data) {
    return (
      <div className="space-y-4 rounded-2xl border border-error/40 bg-error/10 p-6 text-sm text-warm-white">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-error" />
          <div className="space-y-2">
            <p className="font-semibold">Unable to load provider settings</p>
            <p className="text-xs text-muted">{loadError}</p>
          </div>
        </div>
        <Button variant="secondary" size="sm" onClick={() => void loadSettings(true)}>
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </Button>
      </div>
    );
  }

  if (!data) return null;

  const busy = savingPriority || checkingAll || checkingProvider !== null || clearingCache;

  return (
    <div className="space-y-6">
      {/* Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-warm-white">
            API Provider Management
          </h1>
          <p className="text-xs text-muted">
            Dynamically control which movie API provider serves as Primary and which acts as Secondary (Fallback). Changes apply immediately without restarting or redeploying.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="primary"
            size="sm"
            disabled={busy}
            onClick={() =>
              setConfirmChange({
                mode: "swap",
                targetPrimary: data.secondaryProvider,
                targetSecondary: data.primaryProvider,
              })
            }
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            Swap Provider Priority
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={busy}
            onClick={() => void loadSettings(true)}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${checkingAll ? "animate-spin" : ""}`}
            />
            {checkingAll ? "Checking All..." : "Check Health"}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => void handleClearCache()}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear Cache ({data.diagnostics.cache.size})
          </Button>
        </div>
      </div>

      {/* Active Priority Banner */}
      <Card className="border-border-strong bg-charcoal/95">
        <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="font-semibold uppercase tracking-wider text-muted">
              Active Routing Chain
            </span>
            <div className="flex items-center gap-2 rounded-full border border-cinema-red/40 bg-cinema-red/10 px-3 py-1 text-warm-white">
              <span className="h-2 w-2 rounded-full bg-cinema-red" />
              <span className="font-semibold">
                Primary: {getProviderDisplayName(data.primaryProvider)}
              </span>
            </div>
            <span className="text-muted">→</span>
            <div className="flex items-center gap-2 rounded-full border border-gold/35 bg-gold/10 px-3 py-1 text-warm-white">
              <span className="h-2 w-2 rounded-full bg-gold" />
              <span className="font-semibold">
                Secondary: {getProviderDisplayName(data.secondaryProvider)}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-[11px] text-muted">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-gold" />
              Last updated:{" "}
              <strong className="text-warm-white">
                {data.updatedAt ? formatTimestamp(data.updatedAt) : "Default Seed"}
              </strong>
            </span>
            {data.updatedByEmail && (
              <span>
                By <strong className="text-warm-white">{data.updatedByEmail}</strong>
              </span>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Failed Save Banner with Retry */}
      {saveError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-error/50 bg-error/10 p-4 text-xs text-warm-white"
        >
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-error" />
            <div>
              <p className="font-semibold">Priority update could not be saved</p>
              <p className="text-muted">
                {saveError}. Existing routing ({getProviderDisplayName(data.primaryProvider)} as Primary) remains active.
              </p>
            </div>
          </div>
          {lastFailedChange && (
            <Button
              variant="secondary"
              size="sm"
              disabled={savingPriority}
              onClick={() => void executePriorityChange(lastFailedChange)}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry Save
            </Button>
          )}
        </div>
      )}

      {/* Provider Cards Grid */}
      <div className="grid gap-4 md:grid-cols-2">
        {data.providers.map((providerCard) => {
          const isCheckingThis = checkingProvider === providerCard.id || checkingAll;
          const otherId =
            providerCard.id === data.primaryProvider
              ? data.secondaryProvider
              : data.primaryProvider;

          return (
            <Card
              key={providerCard.id}
              className={
                providerCard.isPrimary
                  ? "border-cinema-red/50 shadow-[0_0_24px_rgba(229,9,20,0.08)]"
                  : "border-border"
              }
            >
              <CardHeader className="space-y-2 pb-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Server className="h-4 w-4 text-cinema-red" />
                      <CardTitle className="text-base text-warm-white">
                        {providerCard.name}
                      </CardTitle>
                      <span className="rounded-md border border-border bg-midnight px-2 py-0.5 font-mono text-[11px] text-muted">
                        {providerCard.id}
                      </span>
                    </div>
                    <p className="break-all font-mono text-xs text-muted">
                      {providerCard.baseUrl}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Badge variant={providerCard.isPrimary ? "red" : "gold"}>
                      {providerCard.role}
                    </Badge>
                    <Badge
                      variant={getHealthBadgeVariant(
                        providerCard.health.healthStatus
                      )}
                    >
                      {providerCard.health.healthStatus}
                    </Badge>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-border bg-midnight p-3">
                  <div>
                    <p className="text-[11px] text-muted">Response Time</p>
                    <p className="mt-0.5 font-semibold text-warm-white tabular-nums">
                      {providerCard.health.latencyMs !== null
                        ? `${providerCard.health.latencyMs} ms`
                        : "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-muted">Circuit Breaker</p>
                    <p className="mt-0.5 font-semibold uppercase text-warm-white">
                      {providerCard.circuit.state} (
                      {providerCard.circuit.consecutiveFailures} err)
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-muted">Last Checked</p>
                    <p className="mt-0.5 font-medium text-warm-white">
                      {formatTimestamp(providerCard.health.lastCheckedAt)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-muted">
                      Last Successful Check
                    </p>
                    <p className="mt-0.5 font-medium text-warm-white">
                      {formatTimestamp(providerCard.health.lastSuccessfulAt)}
                    </p>
                  </div>
                </div>

                {providerCard.health.lastError && (
                  <div className="rounded-xl border border-gold/30 bg-gold/10 px-3 py-2 text-[11px] text-warm-white">
                    <span className="font-semibold text-gold">
                      Last Diagnostic:{" "}
                    </span>
                    <span className="text-muted">
                      {providerCard.health.lastError}
                    </span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  {providerCard.isPrimary ? (
                    <span className="inline-flex items-center gap-1.5 rounded-xl border border-success/30 bg-success/10 px-3 py-1.5 font-medium text-success">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Active Primary Provider
                    </span>
                  ) : (
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={busy}
                      onClick={() =>
                        setConfirmChange({
                          mode: "promote",
                          targetPrimary: providerCard.id,
                          targetSecondary: otherId,
                        })
                      }
                    >
                      Set as Primary
                    </Button>
                  )}

                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busy}
                    onClick={() => void handleCheckSingleProvider(providerCard.id)}
                  >
                    <Activity
                      className={`h-3.5 w-3.5 ${isCheckingThis ? "animate-pulse text-gold" : ""}`}
                    />
                    {isCheckingThis ? "Checking..." : "Check Health"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Sanitized Events Table */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Activity className="h-4 w-4 text-cinema-red" />
            Recent Sanitized Provider Events
          </CardTitle>
        </CardHeader>
        <CardContent>
          {data.recentEvents.length === 0 ? (
            <p className="py-4 text-xs text-muted">
              No upstream provider requests recorded in the current server process yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border text-[11px] uppercase text-muted">
                  <tr>
                    <th className="py-2 pr-3">Time</th>
                    <th className="py-2 pr-3">Provider</th>
                    <th className="py-2 pr-3">Route</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Latency</th>
                    <th className="py-2">Fallback</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {data.recentEvents.slice(0, 20).map((ev) => (
                    <tr key={ev.id}>
                      <td className="py-2 pr-3 text-muted">
                        {new Date(ev.occurredAt).toLocaleTimeString()}
                      </td>
                      <td className="py-2 pr-3 font-medium text-warm-white uppercase">
                        {ev.provider}
                      </td>
                      <td className="py-2 pr-3 font-mono text-gold">
                        {ev.routeKey}
                      </td>
                      <td className="py-2 pr-3">
                        <Badge
                          variant={ev.status === "success" ? "success" : "red"}
                        >
                          {ev.status}
                        </Badge>
                      </td>
                      <td className="py-2 pr-3 tabular-nums text-muted">
                        {ev.latencyMs}ms
                      </td>
                      <td className="py-2 text-muted">
                        {ev.fallbackUsed ? "Yes" : "No"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Priority Change Confirmation Modal */}
      {confirmChange && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-priority-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-border-strong bg-charcoal p-6 shadow-2xl">
            <div className="space-y-1">
              <h2
                id="confirm-priority-title"
                className="text-lg font-bold text-warm-white"
              >
                Confirm Provider Priority Change
              </h2>
              <p className="text-xs text-muted">
                This will update live API routing across all users and clear cached catalog metadata immediately.
              </p>
            </div>

            <div className="space-y-2 rounded-xl border border-border bg-midnight p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted">New Primary:</span>
                <Badge variant="red">
                  {getProviderDisplayName(confirmChange.targetPrimary)}
                </Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted">New Secondary (Fallback):</span>
                <Badge variant="gold">
                  {getProviderDisplayName(confirmChange.targetSecondary)}
                </Badge>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <Button
                variant="ghost"
                size="sm"
                disabled={savingPriority}
                onClick={() => setConfirmChange(null)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={savingPriority}
                onClick={() => void executePriorityChange(confirmChange)}
              >
                {savingPriority ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Saving...
                  </>
                ) : (
                  "Confirm Priority Change"
                )}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
