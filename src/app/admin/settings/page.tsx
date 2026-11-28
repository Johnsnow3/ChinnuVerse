"use client";

import React, { useEffect, useState } from "react";
import { Loader2, Save, Settings } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { useToast } from "@/components/ui/ToastProvider";
import type { PublicSiteConfig } from "@/lib/site/config";

export default function AdminSettingsPage() {
  const { toast } = useToast();
  const [cfg, setCfg] = useState<PublicSiteConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/admin/settings", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: PublicSiteConfig | null) => {
        if (data) setCfg(data);
      })
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cfg) return;
    setSaving(true);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          branding: cfg.branding,
          featureFlags: cfg.featureFlags,
          legalLinks: cfg.legalLinks,
        }),
      });
      const json = (await res.json()) as { error?: string } & PublicSiteConfig;
      if (!res.ok) throw new Error(json.error || "Failed to save settings");
      setCfg(json);
      toast({ title: "Site settings updated & audited", tone: "success" });
    } catch (err) {
      toast({
        title: "Save failed",
        description: err instanceof Error ? err.message : undefined,
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading || !cfg) {
    return (
      <div className="flex items-center justify-center gap-2 py-12 text-xs text-muted">
        <Loader2 className="h-4 w-4 animate-spin text-cinema-red" />
        Loading site configuration...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-warm-white">Site Settings</h1>
        <p className="text-xs text-muted">
          Configure platform branding, feature toggles, and legal/community links. Secrets remain environment-only.
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Settings className="h-4 w-4 text-gold" />
              Feature Flags
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            {(
              [
                ["downloads_enabled", "Enable Authorized Downloads"],
                ["guest_mode_enabled", "Allow Guest Browsing & Local Watchlists"],
                ["safe_discovery_filter", "Filter Adult Metadata in Public Rails"],
                ["maintenance_mode", "Show Platform Maintenance Banner"],
              ] as const
            ).map(([key, label]) => (
              <label
                key={key}
                className="flex items-center gap-3 rounded-xl border border-border bg-midnight px-4 py-3 text-xs font-medium text-warm-white cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={cfg.featureFlags[key]}
                  onChange={(e) =>
                    setCfg({
                      ...cfg,
                      featureFlags: {
                        ...cfg.featureFlags,
                        [key]: e.target.checked,
                      },
                    })
                  }
                  className="h-4 w-4 accent-cinema-red"
                />
                <span>{label}</span>
              </label>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Brand & Legal Metadata</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="set-site-name"
                className="block text-xs font-medium text-warm-white"
              >
                Site Name
              </label>
              <input
                id="set-site-name"
                value={cfg.branding.siteName}
                onChange={(e) =>
                  setCfg({
                    ...cfg,
                    branding: { ...cfg.branding, siteName: e.target.value },
                  })
                }
                className="h-10 w-full rounded-xl border border-border-strong bg-midnight px-3 text-xs text-warm-white"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="set-tagline"
                className="block text-xs font-medium text-warm-white"
              >
                Tagline
              </label>
              <input
                id="set-tagline"
                value={cfg.branding.tagline}
                onChange={(e) =>
                  setCfg({
                    ...cfg,
                    branding: { ...cfg.branding, tagline: e.target.value },
                  })
                }
                className="h-10 w-full rounded-xl border border-border-strong bg-midnight px-3 text-xs text-warm-white"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="set-telegram"
                className="block text-xs font-medium text-warm-white"
              >
                Telegram Channel URL
              </label>
              <input
                id="set-telegram"
                type="url"
                value={cfg.branding.telegramChannelUrl}
                onChange={(e) =>
                  setCfg({
                    ...cfg,
                    branding: {
                      ...cfg.branding,
                      telegramChannelUrl: e.target.value,
                    },
                  })
                }
                className="h-10 w-full rounded-xl border border-border-strong bg-midnight px-3 text-xs text-warm-white"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="set-contact"
                className="block text-xs font-medium text-warm-white"
              >
                Creator Contact Link
              </label>
              <input
                id="set-contact"
                value={cfg.legalLinks.contactUrl}
                onChange={(e) =>
                  setCfg({
                    ...cfg,
                    legalLinks: {
                      ...cfg.legalLinks,
                      contactUrl: e.target.value,
                    },
                  })
                }
                className="h-10 w-full rounded-xl border border-border-strong bg-midnight px-3 text-xs text-warm-white"
              />
            </div>
          </CardContent>
        </Card>

        <div className="flex justify-end">
          <Button type="submit" variant="primary" disabled={saving}>
            <Save className="h-4 w-4" />
            {saving ? "Saving Settings..." : "Save & Audit Settings"}
          </Button>
        </div>
      </form>
    </div>
  );
}
