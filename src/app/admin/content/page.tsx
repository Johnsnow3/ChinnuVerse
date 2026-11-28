"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Loader2, Megaphone, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { useToast } from "@/components/ui/ToastProvider";
import type { AdminAnnouncementRecord } from "@/types/admin";

export default function AdminContentNoticesPage() {
  const { toast } = useToast();
  const [announcements, setAnnouncements] = useState<AdminAnnouncementRecord[]>(
    []
  );
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/announcements", { cache: "no-store" });
      const json = (await res.json()) as {
        announcements?: AdminAnnouncementRecord[];
      };
      setAnnouncements(json.announcements ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/admin/announcements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, body, active }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Failed to create notice");
      setTitle("");
      setBody("");
      toast({ title: "Announcement created & audit logged", tone: "success" });
      await load();
    } catch (err) {
      toast({
        title: "Unable to create notice",
        description: err instanceof Error ? err.message : undefined,
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-warm-white">
          Announcements & Notices
        </h1>
        <p className="text-xs text-muted">
          Publish sitewide announcement banners visible across ChinnuVerse.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Plus className="h-4 w-4 text-cinema-red" />
            New Announcement
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="notice-title"
                  className="block text-xs font-medium text-warm-white"
                >
                  Title
                </label>
                <input
                  id="notice-title"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Weekend Watchlist Update"
                  className="h-10 w-full rounded-xl border border-border-strong bg-midnight px-3 text-xs text-warm-white focus:border-cinema-red focus:outline-none"
                />
              </div>

              <label className="flex items-center gap-2.5 self-end rounded-xl border border-border bg-midnight px-3.5 py-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="h-4 w-4 accent-cinema-red"
                />
                <span className="text-xs text-warm-white">
                  Publish Active Immediately
                </span>
              </label>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="notice-body"
                className="block text-xs font-medium text-warm-white"
              >
                Banner message
              </label>
              <textarea
                id="notice-body"
                required
                rows={2}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Short notice displayed cleanly below the navigation bar..."
                className="w-full rounded-xl border border-border-strong bg-midnight p-3 text-xs text-warm-white focus:border-cinema-red focus:outline-none"
              />
            </div>

            <Button type="submit" variant="primary" size="sm" disabled={saving}>
              {saving ? "Publishing..." : "Publish Announcement"}
            </Button>
          </form>
        </CardContent>
      </Card>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-8 text-xs text-muted">
          <Loader2 className="h-4 w-4 animate-spin text-cinema-red" />
          Loading announcements...
        </div>
      ) : announcements.length === 0 ? (
        <div className="rounded-2xl border border-border bg-charcoal p-8 text-center text-xs text-muted">
          No announcements created yet.
        </div>
      ) : (
        <div className="space-y-3">
          {announcements.map((a) => (
            <div
              key={a.id}
              className="flex flex-col gap-3 rounded-2xl border border-border bg-charcoal p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Megaphone className="h-3.5 w-3.5 text-gold" />
                  <span className="text-sm font-semibold text-warm-white">
                    {a.title}
                  </span>
                  <Badge variant={a.active ? "success" : "neutral"}>
                    {a.active ? "Active" : "Paused"}
                  </Badge>
                </div>
                <p className="text-xs text-muted">{a.body}</p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={async () => {
                    await fetch("/api/admin/announcements", {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ id: a.id, active: !a.active }),
                    });
                    await load();
                  }}
                >
                  {a.active ? "Pause" : "Activate"}
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  aria-label={`Delete announcement ${a.title}`}
                  onClick={async () => {
                    await fetch(`/api/admin/announcements?id=${encodeURIComponent(a.id)}`, {
                      method: "DELETE",
                    });
                    toast({ title: "Announcement deleted", tone: "info" });
                    await load();
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
