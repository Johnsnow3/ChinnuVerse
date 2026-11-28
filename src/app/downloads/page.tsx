"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Info, Trash2 } from "lucide-react";
import { LibraryTabsHeader } from "@/components/library/LibraryTabsHeader";
import { Badge, type BadgeVariant } from "@/components/ui/Badge";
import { Button, buttonVariants } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/ToastProvider";
import { useGuestLibrary } from "@/components/providers/GuestLibraryProvider";
import {
  clearDownloadHistory,
  formatBytes,
  readDownloadHistory,
  removeDownloadHistoryItem,
  type DownloadHistoryEntry,
  type DownloadStatus,
} from "@/lib/downloads/history-store";

const STATUS_BADGE: Record<
  DownloadStatus,
  { label: string; variant: BadgeVariant }
> = {
  completed: { label: "Completed", variant: "success" },
  handed_off: { label: "Browser Download", variant: "gold" },
  downloading: { label: "Downloading", variant: "red" },
  started: { label: "Started", variant: "neutral" },
  cancelled: { label: "Cancelled", variant: "outline" },
  failed: { label: "Failed", variant: "red" },
};

export default function DownloadsPage() {
  const { toast } = useToast();
  const { user, clearLibraryScope } = useGuestLibrary();
  const [history, setHistory] = useState<DownloadHistoryEntry[]>([]);
  const [hydrated, setHydrated] = useState(false);

  const reload = () => {
    setHistory(readDownloadHistory());
  };

  useEffect(() => {
    reload();
    setHydrated(true);
    const onUpdated = () => reload();
    window.addEventListener("chinnuverse:downloads-updated", onUpdated);
    return () =>
      window.removeEventListener("chinnuverse:downloads-updated", onUpdated);
  }, []);

  return (
    <div className="mx-auto max-w-[1320px] space-y-8 px-4 py-8 md:px-8 md:py-12">
      <LibraryTabsHeader
        title="Download History"
        subtitle="Authorized download requests initiated on this browser or synced account."
        action={
          history.length > 0 && (
            <Button
              variant="danger"
              size="sm"
              onClick={async () => {
                clearDownloadHistory();
                await clearLibraryScope("downloads");
                reload();
                toast({ title: "Download history cleared", tone: "info" });
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear History
            </Button>
          )
        }
      />

      {/* Honest Device Storage Note */}
      <div className="flex items-start gap-2.5 rounded-xl border border-border bg-charcoal/80 p-4 text-xs leading-relaxed text-muted">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
        <span>
          Download history stores file metadata and request status only — never signed upstream links or file contents. Recorded entries do not guarantee that a file still resides on your device after browser cleanup or manual deletion.
        </span>
      </div>

      {!hydrated ? null : history.length === 0 ? (
        <EmptyState
          title="No download history yet"
          description="Movies and episodes with authorized downloadable variants will appear here once initiated."
          actionHref="/discover"
          actionLabel="Explore Titles"
        />
      ) : (
        <div className="space-y-3">
          {history.map((entry) => {
            const badge = STATUS_BADGE[entry.status];
            const size = formatBytes(entry.sizeBytes);
            const detailHref =
              entry.mediaType === "series"
                ? `/series/${encodeURIComponent(entry.provider)}/${encodeURIComponent(entry.subjectId)}`
                : `/movie/${encodeURIComponent(entry.provider)}/${encodeURIComponent(entry.subjectId)}`;

            return (
              <div
                key={entry.id}
                className="flex flex-col gap-4 rounded-2xl border border-border bg-charcoal p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={badge.variant}>{badge.label}</Badge>
                    <Badge variant="neutral">{entry.qualityLabel}</Badge>
                    <Badge variant="outline">{entry.format}</Badge>
                    {size && <span className="text-xs text-muted">{size}</span>}
                  </div>
                  <h2 className="truncate text-base font-semibold text-warm-white">
                    {entry.titleSnapshot}
                    {entry.season && entry.episode
                      ? ` · S${entry.season} E${entry.episode}`
                      : ""}
                  </h2>
                  <p className="truncate font-mono text-xs text-muted-2">
                    {entry.fileName}
                    {entry.errorCode ? ` · Error: ${entry.errorCode}` : ""}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Link
                    href={detailHref}
                    className={buttonVariants({ variant: "secondary", size: "sm" })}
                  >
                    Open Title
                  </Link>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Remove ${entry.fileName} from history`}
                    onClick={async () => {
                      removeDownloadHistoryItem(entry.id);
                      if (
                        user &&
                        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
                          entry.id
                        )
                      ) {
                        await fetch(
                          `/api/library/downloads?id=${encodeURIComponent(entry.id)}`,
                          { method: "DELETE" }
                        ).catch(() => {});
                      }
                      reload();
                    }}
                  >
                    <Trash2 className="h-4 w-4 text-muted hover:text-error" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
