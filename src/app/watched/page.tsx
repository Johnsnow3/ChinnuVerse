"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Search, Trash2 } from "lucide-react";
import { PosterCard } from "@/components/cinema/PosterCard";
import { LibraryTabsHeader } from "@/components/library/LibraryTabsHeader";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/ToastProvider";
import { useGuestLibrary } from "@/components/providers/GuestLibraryProvider";

type TypeFilter = "all" | "movie" | "series";

export default function WatchedPage() {
  const { toast } = useToast();
  const { watched, toggleWatched, hydrated, clearLibraryScope } =
    useGuestLibrary();
  const [filter, setFilter] = useState<TypeFilter>("all");
  const [query, setQuery] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);

  const visibleItems = useMemo(() => {
    return watched.filter((item) => {
      if (filter !== "all" && item.mediaType !== filter) return false;
      if (query.trim()) {
        return item.title.toLowerCase().includes(query.trim().toLowerCase());
      }
      return true;
    });
  }, [watched, filter, query]);

  return (
    <div className="mx-auto max-w-[1400px] space-y-8 px-4 py-8 md:px-8 md:py-12">
      <LibraryTabsHeader
        title="Watched History"
        subtitle="Movies and series you marked as watched."
        action={
          watched.length > 0 && (
            confirmClear ? (
              <div className="flex items-center gap-2">
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    void clearLibraryScope("watched");
                    setConfirmClear(false);
                    toast({ title: "Watched history cleared", tone: "info" });
                  }}
                >
                  Confirm Clear
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setConfirmClear(false)}
                >
                  Cancel
                </Button>
              </div>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setConfirmClear(true)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear History
              </Button>
            )
          )
        }
      />

      {hydrated && watched.length > 0 && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            {(["all", "movie", "series"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setFilter(t)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium capitalize transition-colors cursor-pointer ${
                  filter === t
                    ? "bg-gold text-midnight"
                    : "border border-border bg-charcoal text-muted hover:text-warm-white"
                }`}
              >
                {t === "all" ? `All (${watched.length})` : t}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3">
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-2" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter watched..."
                aria-label="Filter watched"
                className="h-9 w-full rounded-full border border-border bg-charcoal pl-9 pr-3 text-xs text-warm-white placeholder:text-muted-2 focus:border-cinema-red focus:outline-none"
              />
            </div>
            <Link
              href="/profile/settings"
              className="hidden sm:inline text-xs text-muted hover:text-gold whitespace-nowrap"
            >
              Export / Privacy →
            </Link>
          </div>
        </div>
      )}

      {!hydrated ? null : watched.length === 0 ? (
        <EmptyState
          title="No watched titles yet"
          description="Mark any title as watched from its detail page or after finishing playback."
          actionHref="/discover"
          actionLabel="Discover Titles"
        />
      ) : visibleItems.length === 0 ? (
        <EmptyState
          title="No matching watched titles"
          description="Try clearing the search query or filter."
        />
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:gap-5 lg:grid-cols-5">
          {visibleItems.map((item) => (
            <div key={item.id} className="space-y-2">
              <PosterCard item={item} />
              <button
                type="button"
                onClick={() => toggleWatched(item)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-border bg-charcoal py-1.5 text-[11px] font-medium text-muted hover:border-border-strong hover:text-warm-white cursor-pointer"
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                Remove Watched
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
