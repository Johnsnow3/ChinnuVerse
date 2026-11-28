"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ClipboardList, Download, Loader2, Search } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { buttonVariants } from "@/components/ui/Button";
import type { AdminAuditLogRecord } from "@/types/admin";

export default function AdminAuditPage() {
  const [logs, setLogs] = useState<AdminAuditLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [schemaPending, setSchemaPending] = useState(false);
  const [q, setQ] = useState("");
  const [actionFilter, setActionFilter] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (q.trim()) qs.set("q", q.trim());
      if (actionFilter.trim()) qs.set("action", actionFilter.trim());
      const res = await fetch(`/api/admin/audit?${qs.toString()}`, {
        cache: "no-store",
      });
      const json = (await res.json()) as {
        logs?: AdminAuditLogRecord[];
        schemaPending?: boolean;
      };
      setLogs(json.logs ?? []);
      setSchemaPending(Boolean(json.schemaPending));
    } finally {
      setLoading(false);
    }
  }, [q, actionFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-warm-white">
            Admin Audit Log
          </h1>
          <p className="text-xs text-muted">
            Append-only log of privileged actions with scrubbed metadata and zero secrets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-2" />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search action, target..."
              aria-label="Filter audit logs"
              className="h-9 w-48 rounded-full border border-border bg-charcoal pl-9 pr-3 text-xs text-warm-white"
            />
          </div>
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            aria-label="Filter by audit action"
            className="h-9 rounded-full border border-border bg-charcoal px-3 text-xs text-warm-white"
          >
            <option value="">All Actions</option>
            <option value="bootstrap_admin_role">bootstrap_admin_role</option>
            <option value="set_user_role">set_user_role</option>
            <option value="suspend_user">suspend_user</option>
            <option value="update_site_settings">update_site_settings</option>
            <option value="create_collection">create_collection</option>
            <option value="clear_provider_cache">clear_provider_cache</option>
          </select>
          <a
            href="/api/admin/audit?format=json"
            className={buttonVariants({ variant: "secondary", size: "sm" })}
          >
            <Download className="h-3.5 w-3.5" />
            Export JSON
          </a>
        </div>
      </div>

      {schemaPending ? (
        <div className="rounded-2xl border border-gold/40 bg-gold/10 p-6 text-xs text-warm-white">
          Apply the M8/M9 SQL migrations in Supabase SQL Editor to enable persistent audit log storage.
        </div>
      ) : loading ? (
        <div className="flex items-center justify-center gap-2 py-12 text-xs text-muted">
          <Loader2 className="h-4 w-4 animate-spin text-cinema-red" />
          Loading audit logs...
        </div>
      ) : logs.length === 0 ? (
        <div className="rounded-2xl border border-border bg-charcoal p-8 text-center text-xs text-muted">
          No matching audit records found.
        </div>
      ) : (
        <div className="space-y-2.5">
          {logs.map((entry) => (
            <div
              key={entry.id}
              className="rounded-2xl border border-border bg-charcoal p-4 space-y-2 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <ClipboardList className="h-3.5 w-3.5 text-gold" />
                  <Badge variant="gold">{entry.action}</Badge>
                  <Badge variant="outline">{entry.targetType}</Badge>
                  {entry.targetId && (
                    <span className="font-mono text-[11px] text-muted">
                      target: {entry.targetId}
                    </span>
                  )}
                </div>
                <span className="text-[11px] text-muted-2">
                  {new Date(entry.createdAt).toLocaleString()}
                </span>
              </div>
              <pre className="overflow-x-auto rounded-xl border border-border bg-midnight p-2.5 font-mono text-[11px] text-muted">
                {JSON.stringify(entry.safeMetadata)}
              </pre>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
