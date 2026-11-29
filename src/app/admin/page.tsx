"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  ClipboardList,
  Download,
  FolderKanban,
  Loader2,
  Megaphone,
  PlaySquare,
  RefreshCw,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button, buttonVariants } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";

interface OverviewResponse {
  schemaPending: boolean;
  counts: {
    users: number;
    admins: number;
    watchlistItems: number;
    watchedItems: number;
    progressItems: number;
    downloadRecords: number;
    collections: number;
    activeAnnouncements: number;
  };
  providerPriority?: {
    primaryProvider: "moviebox" | "jsmoviebox";
    secondaryProvider: "moviebox" | "jsmoviebox";
    primaryName: string;
    secondaryName: string;
  };
  providerDiagnostics: {
    cache: { size: number };
    circuits: {
      moviebox: { state: string; consecutiveFailures: number };
      jsmoviebox: { state: string; consecutiveFailures: number };
    };
  };
  recentProviderEvents: Array<{
    id: string;
    provider: string;
    routeKey: string;
    status: string;
    latencyMs: number;
    fallbackUsed: boolean;
    occurredAt: string;
  }>;
  recentAudit: Array<{
    id: string;
    action: string;
    target_type: string;
    target_id: string | null;
    created_at: string;
  }>;
}

export default function AdminOverviewPage() {
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const loadOverview = async () => {
    setLoading(true);
    setErr(null);
    try {
      const res = await fetch("/api/admin/overview", { cache: "no-store" });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error || `HTTP ${res.status}`);
      }
      setData((await res.json()) as OverviewResponse);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to load admin overview.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOverview();
  }, []);

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-2xl border border-border bg-charcoal p-12 text-sm text-muted">
        <Loader2 className="h-5 w-5 animate-spin text-cinema-red" />
        Loading overview metrics...
      </div>
    );
  }

  if (err && !data) {
    return (
      <div className="rounded-2xl border border-error/40 bg-error/10 p-6 text-sm text-warm-white space-y-3">
        <p>{err}</p>
        <Button variant="secondary" size="sm" onClick={() => void loadOverview()}>
          Retry
        </Button>
      </div>
    );
  }

  if (!data) return null;

  const kpis = [
    { label: "Total Accounts", value: data.counts.users, icon: Users, href: "/admin/users" },
    { label: "Admin Accounts", value: data.counts.admins, icon: CheckCircle2, href: "/admin/users" },
    { label: "Watchlist Rows", value: data.counts.watchlistItems, icon: Bookmark },
    { label: "Watched Rows", value: data.counts.watchedItems, icon: CheckCircle2 },
    { label: "Resume States", value: data.counts.progressItems, icon: PlaySquare },
    { label: "Download Logs", value: data.counts.downloadRecords, icon: Download },
    { label: "Collections", value: data.counts.collections, icon: FolderKanban, href: "/admin/collections" },
    { label: "Active Notices", value: data.counts.activeAnnouncements, icon: Megaphone, href: "/admin/content" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-warm-white md:text-3xl">
            Platform Overview
          </h1>
          <p className="text-xs text-muted md:text-sm">
            Operational KPIs, upstream provider circuit status, and recent admin activity.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => void loadOverview()}>
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </Button>
      </div>

      {data.schemaPending && (
        <div className="flex items-start gap-3 rounded-2xl border border-gold/40 bg-gold/10 p-4 text-xs text-warm-white">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
          <span>
            Postgres schema migrations have not been applied yet (tables returning empty). Apply `supabase/migrations/202611280001..0003.sql` in Supabase SQL Editor to enable full DB metrics and mutations.
          </span>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          const body = (
            <Card className="h-full transition-colors hover:border-border-strong">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center justify-between text-xs text-muted">
                  {kpi.label}
                  <Icon className="h-4 w-4 text-gold" />
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold text-warm-white tabular-nums">
                  {kpi.value}
                </p>
              </CardContent>
            </Card>
          );
          return kpi.href ? (
            <Link key={kpi.label} href={kpi.href}>
              {body}
            </Link>
          ) : (
            <div key={kpi.label}>{body}</div>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Provider Summary */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2 text-base">
              <Activity className="h-4 w-4 text-cinema-red" />
              Provider Circuit Health
            </CardTitle>
            <Link
              href="/admin/providers"
              className={buttonVariants({ variant: "ghost", size: "sm" })}
            >
              Inspect →
            </Link>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {(
              [
                {
                  role: "Primary",
                  key: data.providerPriority?.primaryProvider ?? "jsmoviebox",
                  name: data.providerPriority?.primaryName ?? "JSMovieBox API",
                },
                {
                  role: "Secondary",
                  key: data.providerPriority?.secondaryProvider ?? "moviebox",
                  name: data.providerPriority?.secondaryName ?? "MovieBox API",
                },
              ] as const
            ).map((entry) => {
              const state = data.providerDiagnostics.circuits[entry.key].state;
              const isClosed = state.toUpperCase() === "CLOSED";
              return (
                <div
                  key={entry.key}
                  className="flex items-center justify-between rounded-xl border border-border bg-midnight p-3"
                >
                  <span className="font-medium text-warm-white">
                    {entry.role} ({entry.name})
                  </span>
                  <Badge variant={isClosed ? "success" : "red"}>
                    {state.toUpperCase()}
                  </Badge>
                </div>
              );
            })}
            <p className="text-muted">
              Active metadata cache entries:{" "}
              <strong className="text-warm-white">
                {data.providerDiagnostics.cache.size}
              </strong>
            </p>
          </CardContent>
        </Card>

        {/* Recent Audit */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2 text-base">
              <ClipboardList className="h-4 w-4 text-gold" />
              Recent Audit Trail
            </CardTitle>
            <Link
              href="/admin/audit"
              className={buttonVariants({ variant: "ghost", size: "sm" })}
            >
              Full Log →
            </Link>
          </CardHeader>
          <CardContent>
            {data.recentAudit.length === 0 ? (
              <p className="text-xs text-muted py-4">
                No audit entries recorded yet.
              </p>
            ) : (
              <ul className="space-y-2 text-xs">
                {data.recentAudit.map((row) => (
                  <li
                    key={row.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border bg-midnight px-3 py-2"
                  >
                    <div className="min-w-0">
                      <span className="font-mono text-gold">{row.action}</span>{" "}
                      <span className="text-muted">({row.target_type})</span>
                    </div>
                    <span className="shrink-0 text-[10px] text-muted-2">
                      {new Date(row.created_at).toLocaleString()}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
