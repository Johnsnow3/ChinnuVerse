"use client";

import React, { useMemo, useState } from "react";
import { Search, Trash2 } from "lucide-react";
import { PosterCard } from "@/components/cinema/PosterCard";
import { LibraryTabsHeader } from "@/components/library/LibraryTabsHeader";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/ToastProvider";
import { useGuestLibrary } from "@/components/providers/GuestLibraryProvider";

type TypeFilter = "all" | "movie" | "series";

export default function WatchlistPage() {
  const { toast } = useToast();
  const { watchlist, hydrated, clearLibraryScope } = useGuestLibrary();
  const [filter, setFilter] = useState<TypeFilter>("all");
  const [query, setQuery] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);

  const visibleItems = useMemo(() => {
    return watchlist.filter((item) => {
      if (filter !== "all" && item.mediaType !== filter) return false;
      if (query.trim()) {
        return item.title.toLowerCase().includes(query.trim().toLowerCase());
      }
      return true;
    });
  }, [watchlist, filter, query]);

  return (
    <div className="mx-auto max-w-[1400px] space-y-8 px-4 py-8 md:px-8 md:py-12">
      <LibraryTabsHeader
        title="Your Watchlist"
        subtitle="Titles you saved to watch later. Available in guest mode and synced automatically when signed in."
        action={
          watchlist.length > 0 && (
            confirmClear ? (
              <div className="flex items-center gap-2">
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    void clearLibraryScope("watchlist");
                    setConfirmClear(false);
                    toast({ title: "Watchlist cleared", tone: "info" });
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
                Clear All
              </Button>
            )
          )
        }
      />

      {hydrated && watchlist.length > 0 && (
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
                {t === "all" ? `All (${watchlist.length})` : t}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter watchlist..."
              aria-label="Filter watchlist"
              className="h-9 w-full rounded-full border border-border bg-charcoal pl-9 pr-3 text-xs text-warm-white placeholder:text-muted-2 focus:border-cinema-red focus:outline-none"
            />
          </div>
        </div>
      )}

      {!hydrated ? null : watchlist.length === 0 ? (
        <EmptyState
          title="Your watchlist is empty"
          description="Tap the bookmark icon on any movie or series poster to keep track of what you want to watch."
          actionHref="/discover"
          actionLabel="Explore Catalog"
        />
      ) : visibleItems.length === 0 ? (
        <EmptyState
          title="No matching saved titles"
          description="Try clearing the search query or type filter."
        />
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:gap-5 lg:grid-cols-5">
          {visibleItems.map((item) => (
            <PosterCard key={item.id} item={item} />
          ))}
        </div>
      )}
    </div>
  );
}
