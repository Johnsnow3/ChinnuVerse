"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Cloud,
  Film,
  LogOut,
  PlaySquare,
  RefreshCw,
  Settings,
  Shield,
  User as UserIcon,
  Bookmark,
  Download,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button, buttonVariants } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { useGuestLibrary } from "@/components/providers/GuestLibraryProvider";

export default function ProfilePage() {
  const {
    user,
    profile,
    isAdmin,
    syncStatus,
    lastMergeSummary,
    watchlist,
    watched,
    progressEntries,
    downloadHistory,
    hydrated,
    syncAndMergeNow,
    signOut,
  } = useGuestLibrary();

  const [signingOut, setSigningOut] = useState(false);

  const activeProgressCount = progressEntries.filter((p) => !p.completed).length;

  return (
    <div className="mx-auto max-w-[1320px] space-y-8 px-4 py-8 md:px-8 md:py-12">
      <div className="flex flex-col gap-5 rounded-3xl border border-border-strong bg-charcoal p-6 md:flex-row md:items-center md:justify-between md:p-8">
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-cinema-red bg-midnight text-xl font-bold text-warm-white">
            {profile?.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={profile.avatarUrl}
                alt={profile.displayName}
                className="h-full w-full object-cover"
              />
            ) : (
              (profile?.displayName || user?.email || "G")
                .slice(0, 1)
                .toUpperCase()
            )}
          </div>

          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold text-warm-white md:text-3xl">
                {user
                  ? profile?.displayName || user.email?.split("@")[0] || "Member"
                  : "Guest Visitor"}
              </h1>
              {user ? (
                <Badge variant={isAdmin ? "gold" : "red"}>
                  {isAdmin ? "Admin" : "Member"}
                </Badge>
              ) : (
                <Badge variant="outline">Guest Mode</Badge>
              )}
              {user && (
                <Badge variant={syncStatus === "synced" ? "success" : "neutral"}>
                  <Cloud className="mr-1 h-3 w-3" />
                  {syncStatus === "synced"
                    ? "Cloud Sync Active"
                    : syncStatus === "schema_pending"
                    ? "Migrations Pending"
                    : syncStatus === "syncing"
                    ? "Syncing..."
                    : "Sync Ready"}
                </Badge>
              )}
            </div>
            <p className="text-sm text-muted">
              {user
                ? user.email
                : "Your library is saved locally in this browser. Sign in to sync across devices."}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {user ? (
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void syncAndMergeNow(false)}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Sync & Merge Local Data
              </Button>
              <Link
                href="/profile/settings"
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <Settings className="h-3.5 w-3.5" />
                Settings & Privacy
              </Link>
              {isAdmin && (
                <Link
                  href="/admin"
                  className={buttonVariants({ variant: "secondary", size: "sm" })}
                >
                  <Shield className="h-3.5 w-3.5 text-gold" />
                  Admin Console
                </Link>
              )}
              <Button
                variant="ghost"
                size="sm"
                disabled={signingOut}
                onClick={async () => {
                  setSigningOut(true);
                  await signOut();
                  setSigningOut(false);
                }}
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </Button>
            </>
          ) : (
            <>
              <Link
                href="/auth/sign-in"
                className={buttonVariants({ variant: "primary", size: "sm" })}
              >
                <UserIcon className="h-3.5 w-3.5" />
                Sign In
              </Link>
              <Link
                href="/auth/sign-up"
                className={buttonVariants({ variant: "secondary", size: "sm" })}
              >
                Create Account
              </Link>
              <Link
                href="/profile/settings"
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <Settings className="h-3.5 w-3.5" />
                Player Preferences
              </Link>
            </>
          )}
        </div>
      </div>

      {lastMergeSummary && (
        <div className="rounded-2xl border border-success/30 bg-success/10 p-4 text-xs text-warm-white">
          Last sync summary: merged {lastMergeSummary.addedWatchlist} watchlist item(s),{" "}
          {lastMergeSummary.addedWatched} watched item(s),{" "}
          {lastMergeSummary.mergedProgress} progress record(s), and{" "}
          {lastMergeSummary.addedDownloads} download record(s).
        </div>
      )}

      {hydrated && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Link href="/watchlist" className="group">
            <Card className="h-full transition-colors group-hover:border-cinema-red/60">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center justify-between text-sm text-muted">
                  Watchlist
                  <Bookmark className="h-4 w-4 text-cinema-red" />
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-bold text-warm-white tabular-nums">
                  {watchlist.length}
                </p>
                <p className="mt-1 text-xs text-muted">Saved titles to watch</p>
              </CardContent>
            </Card>
          </Link>

          <Link href="/watched" className="group">
            <Card className="h-full transition-colors group-hover:border-cinema-red/60">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center justify-between text-sm text-muted">
                  Watched
                  <CheckCircle2 className="h-4 w-4 text-success" />
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-bold text-warm-white tabular-nums">
                  {watched.length}
                </p>
                <p className="mt-1 text-xs text-muted">Completed movies & shows</p>
              </CardContent>
            </Card>
          </Link>

          <Link href="/continue-watching" className="group">
            <Card className="h-full transition-colors group-hover:border-cinema-red/60">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center justify-between text-sm text-muted">
                  Continue Watching
                  <PlaySquare className="h-4 w-4 text-gold" />
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-bold text-warm-white tabular-nums">
                  {activeProgressCount}
                </p>
                <p className="mt-1 text-xs text-muted">In-progress items</p>
              </CardContent>
            </Card>
          </Link>

          <Link href="/downloads" className="group">
            <Card className="h-full transition-colors group-hover:border-cinema-red/60">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center justify-between text-sm text-muted">
                  Downloads
                  <Download className="h-4 w-4 text-gold" />
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-bold text-warm-white tabular-nums">
                  {downloadHistory.length}
                </p>
                <p className="mt-1 text-xs text-muted">Metadata history records</p>
              </CardContent>
            </Card>
          </Link>
        </div>
      )}

      <div className="rounded-2xl border border-border bg-charcoal/70 p-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Film className="h-5 w-5 text-cinema-red shrink-0" />
          <p className="text-xs text-muted sm:text-sm">
            Looking for your next film or episode? Browse trending titles and curated rails.
          </p>
        </div>
        <Link
          href="/discover"
          className={buttonVariants({ variant: "secondary", size: "sm" })}
        >
          Discover
        </Link>
      </div>
    </div>
  );
}
