"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
  Server,
  ShieldCheck,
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
  error?: string;
  occurredAt: string;
}

interface ProviderManagementPayload {
  primaryProvider: ProviderKey;
  singleProviderMode: boolean;
  updatedAt: string | null;
  updatedBy: string | null;
  updatedByEmail: string | null;
  source: "database" | "default" | "enforced";
  endpoints: {
    primaryHost: string;
  };
  providers: ApiProviderCardInfo[];
  diagnostics: {
    cache: { size: number };
    circuits: {
      jsmoviebox: {
        state: string;
        consecutiveFailures: number;
        cooldownRemainingMs: number;
        lastError?: string;
      };
    };
  };
  recentEvents: ProviderEventRow[];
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

function normalizePayload(raw: Record<string, unknown>): ProviderManagementPayload {
  const endpoints = (raw.endpoints as { primaryHost?: string }) ?? {};
  const diagnostics = raw.diagnostics as ProviderManagementPayload["diagnostics"];
  const c = diagnostics?.circuits?.jsmoviebox;
  const circuitState: "closed" | "open" | "half_open" =
    c?.state?.toLowerCase() === "open"
      ? "open"
      : c?.state?.toLowerCase() === "half_open"
        ? "half_open"
        : "closed";

  const rawProviders = Array.isArray(raw.providers)
    ? (raw.providers as ApiProviderCardInfo[]).filter((p) => p.id === "jsmoviebox")
    : [];

  const providers: ApiProviderCardInfo[] =
    rawProviders.length > 0
      ? rawProviders
      : [
          {
            id: "jsmoviebox",
            name: "JSMovieBox API",
            baseUrl: endpoints.primaryHost || "https://jsmovieboxapi.vercel.app",
            role: "Primary",
            isPrimary: true,
            health: {
              provider: "jsmoviebox",
              healthStatus: "Unknown",
              lastCheckedAt: null,
              lastSuccessfulAt: null,
              latencyMs: null,
              statusCode: null,
              consecutiveFailures: c?.consecutiveFailures ?? 0,
              lastError: c?.lastError ?? null,
            },
            circuit: {
              provider: "jsmoviebox",
              state: circuitState,
              consecutiveFailures: c?.consecutiveFailures ?? 0,
              cooldownRemainingMs: c?.cooldownRemainingMs ?? 0,
              lastError: c?.lastError,
            },
          },
        ];

  return {
    primaryProvider: "jsmoviebox",
    singleProviderMode: true,
    updatedAt: raw.updatedAt ? String(raw.updatedAt) : null,
    updatedBy: raw.updatedBy ? String(raw.updatedBy) : null,
    updatedByEmail: raw.updatedByEmail ? String(raw.updatedByEmail) : null,
    source:
      raw.source === "database"
        ? "database"
        : raw.source === "enforced"
          ? "enforced"
          : "default",
    endpoints: {
      primaryHost: endpoints.primaryHost ?? "https://jsmovieboxapi.vercel.app",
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
  const [loadError, setLoadError] = useState<string | null>(null);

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

  const handleCheckSingleProvider = async () => {
    setCheckingProvider("jsmoviebox");
    try {
      const res = await fetch(`/api/admin/providers/jsmoviebox/health`, {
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
          title: `JSMovieBox API is Online (${json.probe.latencyMs ?? 0}ms).`,
          tone: "success",
        });
      } else {
        toast({
          title: "JSMovieBox API probe reported an issue.",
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
        Loading JSMovieBox API diagnostics & running health check...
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

  const busy = checkingAll || checkingProvider !== null || clearingCache;

  return (
    <div className="space-y-6">
      {/* Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-warm-white">
            API Provider Management
          </h1>
          <p className="text-xs text-muted">
            ChinnuVerse routes all catalog, streaming, subtitle, and download operations exclusively through JSMovieBox API with secondary fallback disabled.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={busy}
            onClick={() => void loadSettings(true)}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${checkingAll ? "animate-spin" : ""}`}
            />
            {checkingAll ? "Checking..." : "Check Health"}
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

      {/* Active Policy Banner */}
      <Card className="border-border-strong bg-charcoal/95">
        <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="font-semibold uppercase tracking-wider text-muted">
              Active API Policy
            </span>
            <div className="flex items-center gap-2 rounded-full border border-cinema-red/40 bg-cinema-red/10 px-3 py-1 text-warm-white">
              <span className="h-2 w-2 rounded-full bg-cinema-red" />
              <span className="font-semibold">
                Sole Primary: JSMovieBox API
              </span>
            </div>
            <div className="flex items-center gap-1.5 rounded-full border border-success/30 bg-success/10 px-3 py-1 text-success">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span className="font-medium">No Secondary Fallback</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-[11px] text-muted">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-gold" />
              Endpoint:{" "}
              <strong className="font-mono text-warm-white">
                {data.endpoints.primaryHost}
              </strong>
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Sole JSMovieBox Provider Card */}
      <div className="grid gap-4">
        {data.providers.map((providerCard) => {
          const isCheckingThis = checkingProvider === providerCard.id || checkingAll;

          return (
            <Card
              key={providerCard.id}
              className="border-cinema-red/50 shadow-[0_0_24px_rgba(229,9,20,0.08)]"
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
                    <Badge variant="red">Sole Primary</Badge>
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
                <div className="grid gap-2.5 rounded-xl border border-border bg-midnight p-3 sm:grid-cols-2 lg:grid-cols-4">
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
                  <span className="inline-flex items-center gap-1.5 rounded-xl border border-success/30 bg-success/10 px-3 py-1.5 font-medium text-success">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Active Primary Provider (Enforced)
                  </span>

                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busy}
                    onClick={() => void handleCheckSingleProvider()}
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
                    <th className="py-2">Latency</th>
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
                      <td className="py-2 tabular-nums text-muted">
                        {ev.latencyMs}ms
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
