"use client";

import React, { useEffect, useState } from "react";
import { Megaphone, X } from "lucide-react";
import type { PublicSiteConfig } from "@/lib/site/config";

export function AnnouncementBanner() {
  const [cfg, setCfg] = useState<PublicSiteConfig | null>(null);
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem("chinnuverse_dismissed_notices_v1");
      if (saved) setDismissedIds(JSON.parse(saved) as string[]);
    } catch {
      // Ignore
    }

    fetch("/api/site/public")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: PublicSiteConfig | null) => {
        if (data) setCfg(data);
      })
      .catch(() => {});
  }, []);

  if (!cfg) return null;

  const activeNotice = cfg.announcements.find(
    (a) => a.active && !dismissedIds.includes(a.id)
  );

  if (!activeNotice && !cfg.featureFlags.maintenance_mode) return null;

  return (
    <div className="space-y-0">
      {cfg.featureFlags.maintenance_mode && (
        <div
          role="status"
          className="border-b border-gold/40 bg-gold/15 px-4 py-2 text-center text-xs font-medium text-warm-white"
        >
          Platform notice: Scheduled maintenance is underway — playback or downloads may be limited briefly.
        </div>
      )}
      {activeNotice && (
        <div
          role="region"
          aria-label="Site announcement"
          className="border-b border-cinema-red/30 bg-cinema-red/12 px-4 py-2 text-xs text-warm-white"
        >
          <div className="mx-auto flex max-w-[1320px] items-center justify-between gap-3 md:px-4">
            <div className="flex items-center gap-2 min-w-0">
              <Megaphone className="h-3.5 w-3.5 shrink-0 text-gold" />
              <p className="truncate">
                <strong className="font-semibold text-gold">
                  {activeNotice.title}:
                </strong>{" "}
                {activeNotice.body}
              </p>
            </div>
            <button
              type="button"
              aria-label="Dismiss announcement"
              onClick={() => {
                const next = [...dismissedIds, activeNotice.id];
                setDismissedIds(next);
                try {
                  sessionStorage.setItem(
                    "chinnuverse_dismissed_notices_v1",
                    JSON.stringify(next)
                  );
                } catch {
                  // Ignore
                }
              }}
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-muted hover:text-warm-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
