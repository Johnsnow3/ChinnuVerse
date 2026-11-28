"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Activity, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { useToast } from "@/components/ui/ToastProvider";

interface ProviderStatusEntry {
  healthy: boolean;
  latencyMs: number;
  statusCode?: number;
  error?: string;
}

interface ProvidersPayload {
  endpoints: {
    primaryHost: string;
    fallbackHost: string;
  };
  diagnostics: {
    cache: { size: number };
    circuits: {
      moviebox: { state: string; consecutiveFailures: number; lastError?: string };
      jsmoviebox: { state: string; consecutiveFailures: number; lastError?: string };
    };
  };
  probeResult: {
    moviebox: ProviderStatusEntry;
    jsmoviebox: ProviderStatusEntry;
  } | null;
  recentEvents: Array<{
    id: string;
    requestId: string;
    provider: string;
    routeKey: string;
    status: string;
    statusCode?: number;
    latencyMs: number;
    fallbackUsed: boolean;
    error?: string;
    occurredAt: string;
  }>;
}

export default function AdminProvidersPage() {
  const { toast } = useToast();
  const [data, setData] = useState<ProvidersPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);

  const load = useCallback(async (withProbe = false) => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/admin/providers${withProbe ? "?probe=1" : ""}`,
        { cache: "no-store" }
      );
      if (res.ok) setData((await res.json()) as ProvidersPayload);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(true);
  }, [load]);

  const runAction = async (action: "clear_cache" | "probe_now") => {
    setWorking(true);
    try {
      const res = await fetch("/api/admin/providers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const json = (await res.json()) as Partial<ProvidersPayload> & { error?: string };
      if (!res.ok) throw new Error(json.error || "Action failed");

      toast({
        title:
          action === "clear_cache"
            ? "Metadata cache cleared & logged"
            : "Live provider health check completed",
        tone: "success",
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              diagnostics: json.diagnostics ?? prev.diagnostics,
              probeResult: json.probeResult ?? prev.probeResult,
              recentEvents: json.recentEvents ?? prev.recentEvents,
            }
          : prev
      );
    } catch (e) {
      toast({
        title: "Action failed",
        description: e instanceof Error ? e.message : undefined,
        tone: "error",
      });
    } finally {
      setWorking(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center gap-2 py-12 text-xs text-muted">
        <Loader2 className="h-4 w-4 animate-spin text-cinema-red" />
        Probing MovieBox & JSMovieBox providers...
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-warm-white">
            Providers & Cache Health
          </h1>
          <p className="text-xs text-muted">
            Monitor Primary (`MovieBox`) and Fallback (`JSMovieBox`) latencies, circuit breakers, and sanitized provider logs.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={working}
            onClick={() => void runAction("probe_now")}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Probe Providers
          </Button>
          <Button
            variant="danger"
            size="sm"
            disabled={working}
            onClick={() => void runAction("clear_cache")}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear Cache ({data.diagnostics.cache.size})
          </Button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {(
          [
            {
              key: "moviebox" as const,
              label: "Primary Provider (MovieBox)",
              host: data.endpoints.primaryHost,
            },
            {
              key: "jsmoviebox" as const,
              label: "Fallback Provider (JSMovieBox)",
              host: data.endpoints.fallbackHost,
            },
          ]
        ).map((item) => {
          const circuit = data.diagnostics.circuits[item.key];
          const probe = data.probeResult?.[item.key];
          return (
            <Card key={item.key}>
              <CardHeader>
                <CardTitle className="flex items-center justify-between text-sm">
                  <span className="flex items-center gap-2">
                    <Activity className="h-4 w-4 text-cinema-red" />
                    {item.label}
                  </span>
                  <Badge variant={circuit.state === "CLOSED" ? "success" : "red"}>
                    {circuit.state}
                  </Badge>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs text-muted">
                <p>
                  Endpoint: <span className="font-mono text-warm-white">{item.host}</span>
                </p>
                {probe && (
                  <p>
                    Latest probe:{" "}
                    <strong className={probe.healthy ? "text-success" : "text-error"}>
                      {probe.healthy ? "Reachable" : "Unreachable"}
                    </strong>{" "}
                    ({probe.latencyMs}ms · HTTP {probe.statusCode ?? "N/A"})
                  </p>
                )}
                <p>Consecutive failures: {circuit.consecutiveFailures}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Recent Sanitized Provider Events
          </CardTitle>
        </CardHeader>
        <CardContent>
          {data.recentEvents.length === 0 ? (
            <p className="text-xs text-muted">
              No provider events recorded yet in this server instance.
            </p>
          ) : (
            <div className="space-y-2 text-xs">
              {data.recentEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-midnight px-3.5 py-2.5"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={ev.status === "success" ? "success" : "red"}>
                      {ev.status}
                    </Badge>
                    <span className="font-mono text-warm-white">{ev.provider}</span>
                    <span className="text-gold">{ev.routeKey}</span>
                    {ev.fallbackUsed && <Badge variant="gold">fallback</Badge>}
                    {ev.error && (
                      <span className="text-error truncate max-w-sm">
                        {ev.error}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-muted-2 tabular-nums">
                    {ev.latencyMs}ms · {new Date(ev.occurredAt).toLocaleTimeString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
