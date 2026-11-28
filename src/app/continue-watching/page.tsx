"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Play, Trash2 } from "lucide-react";
import { LibraryTabsHeader } from "@/components/library/LibraryTabsHeader";
import { Badge } from "@/components/ui/Badge";
import { Button, buttonVariants } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/ToastProvider";
import { useGuestLibrary } from "@/components/providers/GuestLibraryProvider";
import {
  readAllPlaybackProgress,
  resetPlaybackProgress,
  savePlaybackProgress,
} from "@/lib/playback/progress-store";
import type { GuestProgressEntry } from "@/components/home/PersonalHomeRails";

function formatClock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export default function ContinueWatchingPage() {
  const { toast } = useToast();
  const { clearLibraryScope } = useGuestLibrary();
  const [entries, setEntries] = useState<GuestProgressEntry[]>([]);
  const [hydrated, setHydrated] = useState(false);

  const reload = () => {
    const all = readAllPlaybackProgress().sort((a, b) =>
      (b.updatedAt || "").localeCompare(a.updatedAt || "")
    );
    setEntries(all);
  };

  useEffect(() => {
    reload();
    setHydrated(true);
    const onUpdated = () => reload();
    window.addEventListener("chinnuverse:progress-updated", onUpdated);
    return () =>
      window.removeEventListener("chinnuverse:progress-updated", onUpdated);
  }, []);

  const activeItems = entries.filter((e) => !e.completed);

  return (
    <div className="mx-auto max-w-[1320px] space-y-8 px-4 py-8 md:px-8 md:py-12">
      <LibraryTabsHeader
        title="Continue Watching"
        subtitle="Resume movies and TV episodes from your saved playback position."
        action={
          activeItems.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={async () => {
                await clearLibraryScope("progress");
                reload();
                toast({ title: "Playback history cleared", tone: "info" });
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear History
            </Button>
          )
        }
      />

      {!hydrated ? null : activeItems.length === 0 ? (
        <EmptyState
          title="No playback progress yet"
          description="Start watching any movie or TV series episode and your resume progress will appear here."
          actionHref="/discover"
          actionLabel="Discover Titles"
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {activeItems.map((entry) => {
            const pct =
              entry.durationSeconds > 0
                ? Math.min(
                    99,
                    Math.max(
                      1,
                      Math.round(
                        (entry.positionSeconds / entry.durationSeconds) * 100
                      )
                    )
                  )
                : 0;

            const qs = new URLSearchParams();
            if (entry.item.detailPath) qs.set("detailPath", entry.item.detailPath);
            if (entry.season && entry.episode) {
              qs.set("season", String(entry.season));
              qs.set("episode", String(entry.episode));
            }

            const watchHref = `/watch/${encodeURIComponent(
              entry.item.provider
            )}/${encodeURIComponent(entry.item.subjectId)}?${qs.toString()}`;

            return (
              <div
                key={entry.key}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-charcoal p-4"
              >
                <div className="flex gap-4">
                  <div className="h-28 w-20 shrink-0 overflow-hidden rounded-lg border border-border bg-midnight">
                    {entry.item.posterUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={entry.item.posterUrl}
                        alt={entry.item.title}
                        className="h-full w-full object-cover"
                      />
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="outline">
                        {entry.item.mediaType === "series" &&
                        entry.season &&
                        entry.episode
                          ? `S${entry.season} · E${entry.episode}`
                          : "Movie"}
                      </Badge>
                      <Badge variant="gold">{pct}%</Badge>
                    </div>
                    <h2 className="truncate text-base font-semibold text-warm-white">
                      {entry.item.title}
                    </h2>
                    <p className="text-xs text-muted tabular-nums">
                      {formatClock(entry.positionSeconds)} /{" "}
                      {formatClock(entry.durationSeconds)}
                    </p>
                  </div>
                </div>

                <div className="h-1.5 w-full overflow-hidden rounded-full bg-midnight">
                  <div
                    className="h-full bg-cinema-red"
                    style={{ width: `${pct}%` }}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link
                    href={watchHref}
                    className={buttonVariants({ variant: "primary", size: "sm" })}
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    Resume
                  </Link>

                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Mark ${entry.item.title} completed`}
                      onClick={() => {
                        savePlaybackProgress({
                          item: entry.item,
                          positionSeconds: entry.durationSeconds,
                          durationSeconds: entry.durationSeconds,
                          season: entry.season,
                          episode: entry.episode,
                        });
                        reload();
                        toast({
                          title: "Marked as completed",
                          description: entry.item.title,
                          tone: "success",
                        });
                      }}
                    >
                      <CheckCircle2 className="h-4 w-4 text-success" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Remove ${entry.item.title} from history`}
                      onClick={() => {
                        resetPlaybackProgress(
                          entry.item.provider,
                          entry.item.subjectId,
                          entry.season ?? 0,
                          entry.episode ?? 0
                        );
                        reload();
                        toast({
                          title: "Removed from Continue Watching",
                          description: entry.item.title,
                          tone: "info",
                        });
                      }}
                    >
                      <Trash2 className="h-4 w-4 text-muted hover:text-error" />
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
