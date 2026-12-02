"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  Bookmark,
  Compass,
  Film,
  Home,
  Menu,
  PlaySquare,
  Radio,
  Search,
  Send,
  Shield,
  Tv,
  User,
  X,
} from "lucide-react";
import { ChinnuVerseLogo } from "@/components/brand/ChinnuVerseLogo";
import { CommandSearchModal } from "@/components/layout/CommandSearchModal";
import { useGuestLibrary } from "@/components/providers/GuestLibraryProvider";
import { BRAND } from "@/lib/env.public";
import { cn } from "@/lib/utils";

const NAV_LINKS = [
  { href: "/", label: "Home", icon: Home },
  { href: "/discover", label: "Discover", icon: Compass },
  { href: "/discover?type=movie", label: "Movies", icon: Film },
  { href: "/discover?type=series", label: "Series", icon: Tv },
  { href: "/live-tv", label: "Live TV", icon: Radio },
  { href: "/watchlist", label: "Watchlist", icon: Bookmark },
  { href: "/continue-watching", label: "Continue Watching", icon: PlaySquare },
] as const;

function DesktopNavLinks() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const activeType = searchParams.get("type");

  return (
    <nav
      aria-label="Primary navigation"
      className="hidden lg:flex items-center gap-4 xl:gap-5"
    >
      {NAV_LINKS.map((item) => {
        let isActive = false;
        if (item.href === "/") {
          isActive = pathname === "/";
        } else if (item.href === "/live-tv") {
          isActive =
            pathname === "/live-tv" || Boolean(pathname?.startsWith("/live-tv/"));
        } else if (item.href === "/discover?type=movie") {
          isActive = pathname === "/discover" && activeType === "movie";
        } else if (item.href === "/discover?type=series") {
          isActive = pathname === "/discover" && activeType === "series";
        } else if (item.href === "/discover") {
          isActive =
            pathname === "/discover" &&
            activeType !== "movie" &&
            activeType !== "series";
        } else {
          isActive = pathname === item.href;
        }

        return (
          <Link
            key={item.label}
            href={item.href}
            className={cn(
              "relative py-1 text-sm font-medium transition-colors whitespace-nowrap",
              isActive
                ? "text-warm-white"
                : "text-muted hover:text-warm-white"
            )}
          >
            {item.label}
            {isActive && (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 -bottom-0.5 h-0.5 rounded-full bg-cinema-red"
              />
            )}
          </Link>
        );
      })}
    </nav>
  );
}

export function SiteHeader() {
  const pathname = usePathname();
  const { watchlist, user, profile, isAdmin, signOut } = useGuestLibrary();
  const [searchOpen, setSearchOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Global keyboard shortcuts: '/' or Cmd/Ctrl + K opens command search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (inInput) return;

      if (e.key === "/" || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k")) {
        e.preventDefault();
        setSearchOpen(true);
      } else if (e.key === "Escape" && drawerOpen) {
        setDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen]);

  // Close mobile drawer on route change
  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-border/80 bg-midnight/92 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1320px] items-center justify-between gap-2 px-3 sm:gap-3 sm:px-4 md:px-8">
          {/* Left: Brand */}
          <div className="flex min-w-0 items-center gap-3 md:gap-7">
            <Link
              href="/"
              aria-label="ChinnuVerse Home"
              className="flex shrink-0 items-center rounded-lg py-1 transition-opacity hover:opacity-90"
            >
              <ChinnuVerseLogo variant="navbar" size="sm" />
            </Link>

            {/* Center: Desktop Nav */}
            <Suspense fallback={null}>
              <DesktopNavLinks />
            </Suspense>
          </div>

          {/* Right: Actions */}
          <div className="flex items-center gap-2">
            {/* Search Launcher */}
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Open search palette"
              className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-charcoal px-3 text-sm text-muted transition-colors hover:border-border-strong hover:text-warm-white md:px-3.5 cursor-pointer"
            >
              <Search className="h-4 w-4 text-warm-white/80" />
              <span className="hidden md:inline">Search...</span>
              <kbd className="hidden rounded border border-border-strong bg-midnight px-1.5 py-0.5 text-[10px] font-medium text-muted-2 md:inline">
                /
              </kbd>
            </button>

            {/* Telegram Channel Quick Link */}
            <a
              href={BRAND.telegramChannelUrl}
              target="_blank"
              rel="noreferrer"
              aria-label={`Join Telegram channel ${BRAND.telegramChannelHandle}`}
              className="hidden sm:inline-flex h-10 items-center gap-1.5 rounded-full border border-border bg-charcoal px-3 text-xs font-medium text-warm-white/90 transition-colors hover:border-cinema-red/60 hover:text-gold"
            >
              <Send className="h-3.5 w-3.5 text-cinema-red" />
              <span className="hidden xl:inline">Telegram</span>
            </a>

            {/* Watchlist Shortcut + Count */}
            <Link
              href="/watchlist"
              aria-label={`Watchlist (${watchlist.length} saved)`}
              className="relative inline-flex h-10 w-10 items-center justify-center rounded-full border border-border bg-charcoal text-muted transition-colors hover:border-border-strong hover:text-warm-white"
            >
              <Bookmark className="h-4 w-4" />
              {watchlist.length > 0 && (
                <span className="absolute -right-1 -top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-cinema-red px-1 text-[10px] font-bold text-warm-white">
                  {watchlist.length > 99 ? "99+" : watchlist.length}
                </span>
              )}
            </Link>

            {/* Account / Profile or Sign In */}
            {user ? (
              <div className="hidden sm:flex items-center gap-2">
                {isAdmin && (
                  <Link
                    href="/admin"
                    aria-label="Admin Console"
                    className="inline-flex h-10 items-center gap-1.5 rounded-full border border-gold/40 bg-gold/10 px-3 text-xs font-semibold text-gold transition-colors hover:bg-gold/20"
                  >
                    <Shield className="h-3.5 w-3.5" />
                    <span className="hidden xl:inline">Admin</span>
                  </Link>
                )}
                <Link
                  href="/profile"
                  aria-label="Your Profile"
                  className="inline-flex h-10 items-center gap-2 rounded-full border border-border-strong bg-charcoal px-3.5 text-sm font-medium text-warm-white transition-colors hover:border-cinema-red/60"
                >
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-cinema-red text-xs font-bold text-warm-white">
                    {(profile?.displayName || user.email || "U")
                      .slice(0, 1)
                      .toUpperCase()}
                  </span>
                  <span className="max-w-[110px] truncate">
                    {profile?.displayName || user.email?.split("@")[0] || "Account"}
                  </span>
                </Link>
              </div>
            ) : (
              <Link
                href="/auth/sign-in"
                aria-label="Sign in"
                className="hidden sm:inline-flex h-10 items-center gap-2 rounded-full bg-cinema-red px-4 text-sm font-medium text-warm-white shadow-[var(--cv-shadow-red-glow)] transition-colors hover:bg-cinema-red-hover"
              >
                <User className="h-4 w-4" />
                <span>Sign In</span>
              </Link>
            )}

            {/* Mobile Drawer Trigger */}
            <button
              type="button"
              aria-label={drawerOpen ? "Close menu" : "Open menu"}
              aria-expanded={drawerOpen}
              aria-controls="mobile-nav-drawer"
              onClick={() => setDrawerOpen((prev) => !prev)}
              className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-border bg-charcoal text-warm-white transition-colors hover:border-border-strong lg:hidden cursor-pointer"
            >
              {drawerOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      {drawerOpen && (
        <div
          id="mobile-nav-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
          className="fixed inset-0 z-50 flex justify-end bg-midnight/80 backdrop-blur-sm lg:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <div className="flex h-full w-full max-w-xs flex-col border-l border-border bg-charcoal p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-border pb-4">
              <ChinnuVerseLogo variant="navbar" size="sm" />
              <button
                type="button"
                aria-label="Close navigation drawer"
                onClick={() => setDrawerOpen(false)}
                className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-border bg-midnight text-warm-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="mt-5 flex-1 space-y-1.5 overflow-y-auto">
              {NAV_LINKS.map((item) => {
                const Icon = item.icon;
                const isActive =
                  item.href === "/live-tv"
                    ? pathname === "/live-tv" || Boolean(pathname?.startsWith("/live-tv/"))
                    : pathname === item.href;
                return (
                  <Link
                    key={item.label}
                    href={item.href}
                    className={cn(
                      "flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-medium transition-colors hover:bg-charcoal-elevated",
                      isActive
                        ? "bg-charcoal-elevated text-warm-white border border-cinema-red/30"
                        : "text-warm-white/90"
                    )}
                  >
                    <Icon className="h-4 w-4 text-cinema-red" />
                    {item.label}
                  </Link>
                );
              })}

              <div className="my-4 border-t border-border pt-4 space-y-1.5">
                <Link
                  href="/watched"
                  className="flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm text-muted hover:bg-charcoal-elevated hover:text-warm-white"
                >
                  Watched History
                </Link>
                <Link
                  href="/downloads"
                  className="flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm text-muted hover:bg-charcoal-elevated hover:text-warm-white"
                >
                  Downloads
                </Link>
                <Link
                  href="/profile"
                  className="flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm text-muted hover:bg-charcoal-elevated hover:text-warm-white"
                >
                  Profile & Preferences
                </Link>
                <Link
                  href="/admin"
                  className="flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm text-gold hover:bg-charcoal-elevated"
                >
                  <Shield className="h-4 w-4" />
                  Admin Console
                </Link>
              </div>
            </nav>

            <div className="space-y-2.5 border-t border-border pt-4">
              {user ? (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    void signOut();
                  }}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-full border border-border-strong bg-midnight text-sm font-semibold text-warm-white hover:border-cinema-red cursor-pointer"
                >
                  <User className="h-4 w-4" />
                  Sign Out ({profile?.displayName || user.email?.split("@")[0]})
                </button>
              ) : (
                <Link
                  href="/auth/sign-in"
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-cinema-red text-sm font-semibold text-warm-white"
                >
                  <User className="h-4 w-4" />
                  Sign In / Create Account
                </Link>
              )}
              <a
                href={BRAND.telegramChannelUrl}
                target="_blank"
                rel="noreferrer"
                className="flex h-10 w-full items-center justify-center gap-2 rounded-full border border-border-strong bg-midnight text-xs font-medium text-warm-white"
              >
                <Send className="h-3.5 w-3.5 text-cinema-red" />
                Join {BRAND.telegramChannelHandle}
              </a>
            </div>
          </div>
        </div>
      )}

      <CommandSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
      />
    </>
  );
}
