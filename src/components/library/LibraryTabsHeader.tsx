"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bookmark,
  CheckCircle2,
  Cloud,
  CloudOff,
  Download,
  Loader2,
  PlaySquare,
  RefreshCw,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button, buttonVariants } from "@/components/ui/Button";
import { useGuestLibrary } from "@/components/providers/GuestLibraryProvider";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/watchlist", label: "Watchlist", icon: Bookmark },
  { href: "/watched", label: "Watched", icon: CheckCircle2 },
  { href: "/continue-watching", label: "Continue Watching", icon: PlaySquare },
  { href: "/downloads", label: "Downloads", icon: Download },
] as const;

export function LibraryTabsHeader({
  title,
  subtitle,
  action,
  hideStatusBadge = false,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  hideStatusBadge?: boolean;
}) {
  const pathname = usePathname();
  const { user, syncStatus, syncAndMergeNow } = useGuestLibrary();

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="mt-1.5 h-7 w-1.5 shrink-0 rounded-full bg-cinema-red"
          />
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-3xl font-bold text-warm-white md:text-4xl">
                {title}
              </h1>
              {!hideStatusBadge &&
                (user ? (
                  <Badge
                    variant={
                      syncStatus === "synced"
                        ? "success"
                        : syncStatus === "schema_pending" || syncStatus === "error"
                        ? "gold"
                        : "neutral"
                    }
                  >
                    {syncStatus === "syncing" ? (
                      <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                    ) : (
                      <Cloud className="mr-1 h-3 w-3" />
                    )}
                    {syncStatus === "synced"
                      ? "Cloud Synced"
                      : syncStatus === "syncing"
                      ? "Syncing..."
                      : syncStatus === "schema_pending"
                      ? "Local Cache (Schema Pending)"
                      : "Sync Attention Needed"}
                  </Badge>
                ) : (
                  <Badge variant="outline">
                    <CloudOff className="mr-1 h-3 w-3" />
                    Guest Local Mode
                  </Badge>
                ))}
            </div>
            {subtitle && <p className="text-sm text-muted">{subtitle}</p>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {user ? (
            <Button
              variant="secondary"
              size="sm"
              disabled={syncStatus === "syncing"}
              onClick={() => void syncAndMergeNow(false)}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Sync Now
            </Button>
          ) : (
            <Link
              href={`/auth/sign-in?next=${encodeURIComponent(pathname || "/watchlist")}`}
              className={buttonVariants({ variant: "secondary", size: "sm" })}
            >
              Sign In to Sync Across Devices
            </Link>
          )}
          {action}
        </div>
      </div>

      <nav
        aria-label="Library sections"
        className="flex items-center gap-2 overflow-x-auto border-b border-border pb-3 no-scrollbar"
      >
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = pathname === tab.href;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={cn(
                "inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-xs font-medium transition-colors",
                active
                  ? "bg-cinema-red text-warm-white"
                  : "border border-border bg-charcoal text-muted hover:text-warm-white"
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
