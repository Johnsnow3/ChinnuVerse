"use client";

import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Bookmark,
  CheckCircle2,
  Compass,
  Download,
  Film,
  Home,
  Layers,
  Menu,
  PlaySquare,
  Radio,
  Search,
  Send,
  Settings,
  Shield,
  Trophy,
  Tv,
  User,
  X,
} from "lucide-react";
import { ChinnuVerseLogo } from "@/components/brand/ChinnuVerseLogo";
import { getTitleDetailHref } from "@/components/cinema/PosterCard";
import { CommandSearchModal } from "@/components/layout/CommandSearchModal";
import { GlobalSearchDropdown } from "@/components/layout/GlobalSearchDropdown";
import { useGuestLibrary } from "@/components/providers/GuestLibraryProvider";
import { BRAND } from "@/lib/env.public";
import { cn } from "@/lib/utils";
import type { SearchSuggestionItem } from "@/types/provider";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  liveBadge?: boolean;
}

const DESKTOP_NAV_LINKS: NavItem[] = [
  { href: "/", label: "Home", icon: Home },
  { href: "/discover?type=movie", label: "Movies", icon: Film },
  { href: "/discover?type=series", label: "Series", icon: Tv },
  { href: "/providers", label: "OTT", icon: Layers },
  { href: "/live-tv", label: "Live TV", icon: Radio, liveBadge: true },
  { href: "/live-tv?category=Live+Sports", label: "Sports", icon: Trophy },
  { href: "/downloads", label: "Downloads", icon: Download },
];

const DRAWER_PRIMARY_LINKS: NavItem[] = [
  { href: "/", label: "Home", icon: Home },
  { href: "/discover?view=trending", label: "Trending", icon: Compass },
  { href: "/discover?type=movie", label: "Movies", icon: Film },
  { href: "/discover?type=series", label: "Series", icon: Tv },
  { href: "/providers", label: "OTT", icon: Layers },
  { href: "/live-tv?category=Live+Sports", label: "Live Sport", icon: Trophy },
  { href: "/live-tv", label: "Live TV", icon: Radio, liveBadge: true },
];

function isNavItemActive(
  href: string,
  pathname: string | null,
  activeType: string | null,
  activeView: string | null,
  activeCategory: string | null
): boolean {
  const catLower = (activeCategory || "").toLowerCase();
  if (href === "/") return pathname === "/";
  if (href === "/discover?view=trending") {
    return (
      pathname === "/discover" &&
      (activeView === "trending" || (!activeType && !activeCategory))
    );
  }
  if (href === "/discover?type=movie") {
    return pathname === "/discover" && activeType === "movie";
  }
  if (href === "/discover?type=series") {
    return pathname === "/discover" && activeType === "series";
  }
  if (href === "/live-tv?category=Live+Sports") {
    return (
      pathname === "/live-tv" &&
      (catLower === "live sports" || catLower === "sports")
    );
  }
  if (href === "/live-tv") {
    return (
      (pathname === "/live-tv" || Boolean(pathname?.startsWith("/live-tv/"))) &&
      catLower !== "live sports" &&
      catLower !== "sports"
    );
  }
  if (href === "/providers") {
    return pathname === "/providers" || Boolean(pathname?.startsWith("/providers/"));
  }
  return pathname === href;
}

function DesktopNavLinks() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const activeType = searchParams.get("type");
  const activeView = searchParams.get("view");
  const activeCategory = searchParams.get("category");

  return (
    <nav
      aria-label="Primary navigation"
      className="hidden lg:flex items-center gap-1 xl:gap-1.5"
    >
      {DESKTOP_NAV_LINKS.map((item) => {
        const isActive = isNavItemActive(
          item.href,
          pathname,
          activeType,
          activeView,
          activeCategory
        );

        return (
          <Link
            key={item.label}
            href={item.href}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition-all whitespace-nowrap",
              isActive
                ? "bg-cinema-red text-warm-white shadow-[var(--cv-shadow-red-glow)] font-semibold"
                : "text-warm-white/75 hover:bg-charcoal hover:text-warm-white"
            )}
          >
            <span>{item.label}</span>
            {item.liveBadge && (
              <span
                className={cn(
                  "rounded px-1.5 py-0.5 text-[9px] font-bold tracking-wider uppercase leading-none",
                  isActive
                    ? "bg-white/20 text-white"
                    : "bg-cinema-red text-white"
                )}
              >
                LIVE
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

function DrawerPrimaryNav({
  pathname,
  onNavigate,
}: {
  pathname: string | null;
  onNavigate: () => void;
}) {
  const searchParams = useSearchParams();
  const activeType = searchParams.get("type");
  const activeView = searchParams.get("view");
  const activeCategory = searchParams.get("category");

  return (
    <>
      {DRAWER_PRIMARY_LINKS.map((item) => {
        const Icon = item.icon;
        const isActive = isNavItemActive(
          item.href,
          pathname,
          activeType,
          activeView,
          activeCategory
        );

        return (
          <Link
            key={item.label}
            href={item.href}
            onClick={onNavigate}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "flex min-h-12 items-center justify-between rounded-xl px-4 text-sm font-medium transition-colors",
              isActive
                ? "bg-charcoal-elevated text-warm-white border border-border-strong shadow-sm"
                : "text-warm-white/85 hover:bg-charcoal/80 hover:text-warm-white"
            )}
          >
            <span className="flex items-center gap-3.5">
              <Icon
                className={cn(
                  "h-[18px] w-[18px]",
                  isActive ? "text-cinema-red" : "text-muted"
                )}
              />
              <span>{item.label}</span>
            </span>
            {item.liveBadge && (
              <span className="rounded-md bg-cinema-red px-2 py-0.5 text-[10px] font-bold tracking-wider text-white uppercase">
                LIVE
              </span>
            )}
          </Link>
        );
      })}
    </>
  );
}

export function SiteHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const { watchlist, user, profile, isAdmin, signOut } = useGuestLibrary();
  const [searchOpen, setSearchOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [headerQuery, setHeaderQuery] = useState("");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<SearchSuggestionItem[]>([]);
  const [suggestLoading, setSuggestLoading] = useState(false);
  const [suggestError, setSuggestError] = useState<string | null>(null);
  const [suggestActiveIdx, setSuggestActiveIdx] = useState(-1);
  const [suggestNonce, setSuggestNonce] = useState(0);
  const [searchPlaceholder, setSearchPlaceholder] = useState("Search");

  const searchContainerRef = useRef<HTMLDivElement>(null);
  const suggestCacheRef = useRef<Map<string, SearchSuggestionItem[]>>(new Map());
  const suggestAbortRef = useRef<AbortController | null>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const drawerCloseButtonRef = useRef<HTMLButtonElement>(null);
  const drawerPanelRef = useRef<HTMLDivElement>(null);
  const prevDrawerOpenRef = useRef(false);

  // Global keyboard shortcuts: '/' or Cmd/Ctrl + K opens command search; Escape closes drawer
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && drawerOpen) {
        e.preventDefault();
        setDrawerOpen(false);
        return;
      }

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
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen]);

  // Body scroll lock + focus trap & restore for accessible slide-out drawer
  useEffect(() => {
    if (!drawerOpen) {
      document.body.style.overflow = "";
      if (prevDrawerOpenRef.current) {
        menuButtonRef.current?.focus();
      }
      prevDrawerOpenRef.current = false;
      return;
    }

    prevDrawerOpenRef.current = true;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focusTimer = window.setTimeout(() => {
      drawerCloseButtonRef.current?.focus();
    }, 15);

    const onTrapTab = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || !drawerPanelRef.current) return;
      const focusable = drawerPanelRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (focusable.length === 0) return;
      const first = focusable[0]!;
      const last = focusable[focusable.length - 1]!;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", onTrapTab);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", onTrapTab);
      document.body.style.overflow = prevOverflow;
    };
  }, [drawerOpen]);

  // Close mobile drawer & search dropdown on route change
  useEffect(() => {
    setDrawerOpen(false);
    setDropdownOpen(false);
    setSuggestActiveIdx(-1);
  }, [pathname]);

  // Responsive search placeholder so mobile avoids mid-word clipping while desktop matches reference
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(min-width: 640px)");
    const sync = () => {
      setSearchPlaceholder(
        mq.matches ? "Search movies, series, OTT..." : "Search"
      );
    };
    sync();
    mq.addEventListener?.("change", sync);
    return () => mq.removeEventListener?.("change", sync);
  }, []);

  // Outside tap / click closes search dropdown without interfering with internal clicks
  useEffect(() => {
    if (!dropdownOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(e.target as Node)
      ) {
        setDropdownOpen(false);
        setSuggestActiveIdx(-1);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [dropdownOpen]);

  // Debounced live header suggestions (280ms, min 2 chars, AbortController + Map cache)
  useEffect(() => {
    const trimmed = headerQuery.trim();
    if (trimmed.length < 2) {
      suggestAbortRef.current?.abort();
      setSuggestions([]);
      setSuggestLoading(false);
      setSuggestError(null);
      setSuggestActiveIdx(-1);
      return;
    }

    const cacheKey = trimmed.toLowerCase();
    const cached = suggestCacheRef.current.get(cacheKey);
    if (cached && suggestNonce === 0) {
      setSuggestions(cached);
      setSuggestLoading(false);
      setSuggestError(null);
      return;
    }

    const controller = new AbortController();
    suggestAbortRef.current?.abort();
    suggestAbortRef.current = controller;
    setSuggestLoading(true);
    setSuggestError(null);

    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/catalog/suggestions?q=${encodeURIComponent(trimmed)}&perPage=6&rich=1`,
          { signal: controller.signal }
        );
        if (!res.ok) {
          throw new Error("Could not load suggestions");
        }
        const data = (await res.json()) as { items?: SearchSuggestionItem[] };
        if (controller.signal.aborted) return;
        const nextItems = Array.isArray(data.items) ? data.items.slice(0, 6) : [];
        if (suggestCacheRef.current.size >= 30) {
          const oldest = suggestCacheRef.current.keys().next().value;
          if (oldest) suggestCacheRef.current.delete(oldest);
        }
        suggestCacheRef.current.set(cacheKey, nextItems);
        setSuggestions(nextItems);
        setSuggestActiveIdx(-1);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (!controller.signal.aborted) {
          setSuggestError("Unable to load suggestions right now.");
          setSuggestions([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setSuggestLoading(false);
        }
      }
    }, 280);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [headerQuery, suggestNonce]);

  const navigateSuggestion = useCallback(
    (href: string) => {
      setDropdownOpen(false);
      setSuggestActiveIdx(-1);
      router.push(href);
    },
    [router]
  );

  const submitHeaderSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = headerQuery.trim();
    if (
      dropdownOpen &&
      suggestActiveIdx >= 0 &&
      suggestActiveIdx < suggestions.length
    ) {
      const picked = suggestions[suggestActiveIdx]!;
      const href = picked.subject
        ? getTitleDetailHref(picked.subject)
        : `/search?q=${encodeURIComponent(picked.word)}`;
      navigateSuggestion(href);
      return;
    }
    if (q) {
      setDropdownOpen(false);
      setSuggestActiveIdx(-1);
      router.push(`/search?q=${encodeURIComponent(q)}`);
    } else {
      setSearchOpen(true);
    }
  };

  return (
    <>
      <header className="sticky top-0 z-40 w-full max-w-full border-b border-border/80 bg-midnight/96 md:bg-midnight/92 md:backdrop-blur-md">
        <div className="mx-auto flex h-14 sm:h-16 w-full max-w-[1400px] min-w-0 items-center justify-between gap-1.5 px-2.5 sm:gap-3 sm:px-4 md:px-8">
          {/* Left cluster: Hamburger (mobile/tablet) + Brand + Desktop Nav */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-3 md:gap-6">
            <button
              ref={menuButtonRef}
              type="button"
              aria-label={drawerOpen ? "Close menu" : "Open menu"}
              aria-expanded={drawerOpen}
              aria-controls="mobile-nav-drawer"
              onClick={() => setDrawerOpen((prev) => !prev)}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-warm-white transition-colors hover:bg-charcoal lg:hidden cursor-pointer"
            >
              {drawerOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>

            <Link
              href="/"
              aria-label="ChinnuVerse Home"
              className="flex shrink-0 items-center rounded-lg py-1 transition-opacity hover:opacity-90"
            >
              <ChinnuVerseLogo
                variant="navbar"
                size="sm"
                className="[&_span]:text-[15px] min-[380px]:[&_span]:text-lg"
              />
            </Link>

            <Suspense fallback={null}>
              <DesktopNavLinks />
            </Suspense>
          </div>

          {/* Center/Right: Pill search bar + anchored live suggestions dropdown + account actions */}
          <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5 sm:gap-2.5">
            <div
              ref={searchContainerRef}
              className="relative flex min-w-0 flex-1 max-w-[130px] min-[360px]:max-w-[165px] min-[410px]:max-w-[230px] sm:max-w-[300px] xl:max-w-[350px]"
            >
              <form
                onSubmit={submitHeaderSearch}
                role="search"
                aria-label="Global title search"
                className="flex h-9 sm:h-10 w-full min-w-0 items-center gap-1 rounded-full border border-border-strong bg-charcoal/95 pl-2.5 pr-1 sm:pl-3.5 transition-colors focus-within:border-cinema-red"
              >
                <input
                  type="search"
                  role="combobox"
                  aria-expanded={dropdownOpen && headerQuery.trim().length >= 2}
                  aria-controls="header-live-suggestions"
                  aria-autocomplete="list"
                  aria-activedescendant={
                    dropdownOpen && suggestActiveIdx >= 0 && suggestActiveIdx < suggestions.length
                      ? `header-live-suggestions-opt-${suggestActiveIdx}`
                      : undefined
                  }
                  value={headerQuery}
                  onFocus={() => {
                    if (headerQuery.trim().length >= 2) setDropdownOpen(true);
                  }}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setHeaderQuery(nextVal);
                    setSuggestNonce(0);
                    setDropdownOpen(nextVal.trim().length >= 2);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      if (dropdownOpen) {
                        e.preventDefault();
                        setDropdownOpen(false);
                        setSuggestActiveIdx(-1);
                      }
                      return;
                    }
                    if (!dropdownOpen) return;
                    if (e.key === "ArrowDown") {
                      e.preventDefault();
                      const maxIdx = suggestions.length > 0 ? suggestions.length : 0;
                      setSuggestActiveIdx((prev) => (prev < maxIdx ? prev + 1 : 0));
                    } else if (e.key === "ArrowUp") {
                      e.preventDefault();
                      const maxIdx = suggestions.length > 0 ? suggestions.length : 0;
                      setSuggestActiveIdx((prev) => (prev > 0 ? prev - 1 : maxIdx));
                    }
                  }}
                  placeholder={searchPlaceholder}
                  aria-label="Search movies, series, and channels"
                  className="h-full min-w-0 w-0 flex-1 bg-transparent text-xs sm:text-sm text-warm-white placeholder:text-muted-2 focus:outline-none"
                />
                {headerQuery && (
                  <button
                    type="button"
                    aria-label="Clear search query"
                    onClick={() => {
                      suggestAbortRef.current?.abort();
                      setHeaderQuery("");
                      setSuggestions([]);
                      setDropdownOpen(false);
                      setSuggestActiveIdx(-1);
                    }}
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-muted hover:text-warm-white cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
                <button
                  type="submit"
                  aria-label="Submit search"
                  className="inline-flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full bg-cinema-red text-white shadow-sm transition-colors hover:bg-cinema-red-hover cursor-pointer"
                >
                  <Search className="h-3.5 w-3.5" />
                </button>
              </form>

              <GlobalSearchDropdown
                id="header-live-suggestions"
                query={headerQuery}
                open={dropdownOpen}
                loading={suggestLoading}
                error={suggestError}
                items={suggestions}
                activeIndex={suggestActiveIdx}
                onActiveIndexChange={setSuggestActiveIdx}
                onSelectHref={navigateSuggestion}
                onRetry={() => {
                  suggestCacheRef.current.delete(headerQuery.trim().toLowerCase());
                  setSuggestNonce((n) => n + 1);
                }}
                onSeeAll={() =>
                  navigateSuggestion(
                    `/search?q=${encodeURIComponent(headerQuery.trim())}`
                  )
                }
              />
            </div>

            {/* Quick Command Search Palette shortcut (desktop) */}
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Open quick command search"
              title="Quick Search (Press /)"
              className="hidden xl:inline-flex h-10 items-center gap-1.5 rounded-full border border-border bg-charcoal px-2.5 text-xs text-muted transition-colors hover:border-border-strong hover:text-warm-white cursor-pointer"
            >
              <kbd className="rounded bg-midnight px-1.5 py-0.5 font-mono text-[10px] font-semibold text-warm-white/80">
                /
              </kbd>
            </button>

            {/* Watchlist Shortcut + Count */}
            <Link
              href="/watchlist"
              aria-label={`Watchlist (${watchlist.length} saved)`}
              className="relative hidden sm:inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-charcoal text-muted transition-colors hover:border-border-strong hover:text-warm-white"
            >
              <Bookmark className="h-4 w-4" />
              {watchlist.length > 0 && (
                <span className="absolute -right-1 -top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-cinema-red px-1 text-[10px] font-bold text-warm-white">
                  {watchlist.length > 99 ? "99+" : watchlist.length}
                </span>
              )}
            </Link>

            {/* Account / Profile or Sign In (visible cleanly on BOTH mobile and desktop) */}
            {user ? (
              <div className="flex shrink-0 items-center gap-2">
                {isAdmin && (
                  <Link
                    href="/admin"
                    aria-label="Admin Console"
                    className="hidden md:inline-flex h-10 items-center gap-1.5 rounded-full border border-gold/40 bg-gold/10 px-3 text-xs font-semibold text-gold transition-colors hover:bg-gold/20"
                  >
                    <Shield className="h-3.5 w-3.5" />
                    <span className="hidden xl:inline">Admin</span>
                  </Link>
                )}
                <Link
                  href="/profile"
                  aria-label="Your Profile"
                  className="inline-flex h-9 sm:h-10 items-center gap-2 rounded-full border border-border-strong bg-charcoal px-2 sm:px-3 text-xs sm:text-sm font-medium text-warm-white transition-colors hover:border-cinema-red/60"
                >
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-cinema-red text-xs font-bold text-warm-white">
                    {(profile?.displayName || user.email || "U")
                      .slice(0, 1)
                      .toUpperCase()}
                  </span>
                  <span className="hidden md:inline max-w-[105px] truncate">
                    {profile?.displayName || user.email?.split("@")[0] || "Account"}
                  </span>
                </Link>
              </div>
            ) : (
              <Link
                href="/auth/sign-in"
                aria-label="Sign in"
                className="inline-flex h-9 sm:h-10 shrink-0 items-center gap-1.5 rounded-full border border-border-strong bg-charcoal px-2.5 sm:bg-cinema-red sm:border-cinema-red sm:px-4 text-xs sm:text-sm font-medium text-warm-white transition-colors hover:bg-cinema-red hover:border-cinema-red whitespace-nowrap"
              >
                <User className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                <span className="hidden min-[380px]:inline">Sign In</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Left Slide-out Mobile Navigation Drawer (matching reference screenshot) */}
      {drawerOpen && (
        <div
          id="mobile-nav-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
          className="fixed inset-0 z-50 flex justify-start bg-black/75 backdrop-blur-sm lg:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <div
            ref={drawerPanelRef}
            className="flex h-full w-[82%] max-w-[310px] flex-col border-r border-border bg-midnight p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-border pb-4">
              <Link
                href="/"
                onClick={() => setDrawerOpen(false)}
                className="flex items-center"
              >
                <ChinnuVerseLogo variant="navbar" size="sm" />
              </Link>
              <button
                ref={drawerCloseButtonRef}
                type="button"
                aria-label="Close navigation drawer"
                onClick={() => setDrawerOpen(false)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-border bg-charcoal text-warm-white transition-colors hover:border-cinema-red cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav
              aria-label="Slide-out navigation menu"
              className="mt-4 flex-1 space-y-1.5 overflow-y-auto pr-1"
            >
              <Suspense fallback={null}>
                <DrawerPrimaryNav
                  pathname={pathname}
                  onNavigate={() => setDrawerOpen(false)}
                />
              </Suspense>

              <div className="my-4 border-t border-border pt-4 space-y-1">
                <Link
                  href="/watchlist"
                  onClick={() => setDrawerOpen(false)}
                  className="flex min-h-11 items-center justify-between rounded-xl px-4 text-sm text-muted hover:bg-charcoal-elevated hover:text-warm-white"
                >
                  <span className="flex items-center gap-3.5">
                    <Bookmark className="h-4 w-4" />
                    Watchlist
                  </span>
                  {watchlist.length > 0 && (
                    <span className="rounded-full bg-charcoal-elevated px-2 py-0.5 font-mono text-[11px] font-semibold text-warm-white">
                      {watchlist.length}
                    </span>
                  )}
                </Link>
                <Link
                  href="/continue-watching"
                  onClick={() => setDrawerOpen(false)}
                  className="flex min-h-11 items-center gap-3.5 rounded-xl px-4 text-sm text-muted hover:bg-charcoal-elevated hover:text-warm-white"
                >
                  <PlaySquare className="h-4 w-4" />
                  Continue Watching
                </Link>
                <Link
                  href="/downloads"
                  onClick={() => setDrawerOpen(false)}
                  className="flex min-h-11 items-center gap-3.5 rounded-xl px-4 text-sm text-muted hover:bg-charcoal-elevated hover:text-warm-white"
                >
                  <Download className="h-4 w-4" />
                  Downloads
                </Link>
                <Link
                  href="/watched"
                  onClick={() => setDrawerOpen(false)}
                  className="flex min-h-11 items-center gap-3.5 rounded-xl px-4 text-sm text-muted hover:bg-charcoal-elevated hover:text-warm-white"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Watched History
                </Link>
                <Link
                  href="/profile"
                  onClick={() => setDrawerOpen(false)}
                  className="flex min-h-11 items-center gap-3.5 rounded-xl px-4 text-sm text-muted hover:bg-charcoal-elevated hover:text-warm-white"
                >
                  <Settings className="h-4 w-4" />
                  Profile & Preferences
                </Link>
                <Link
                  href="/admin"
                  onClick={() => setDrawerOpen(false)}
                  className="flex min-h-11 items-center gap-3.5 rounded-xl px-4 text-sm text-gold hover:bg-charcoal-elevated"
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
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-full border border-border-strong bg-charcoal text-sm font-semibold text-warm-white hover:border-cinema-red cursor-pointer"
                >
                  <User className="h-4 w-4" />
                  Sign Out ({profile?.displayName || user.email?.split("@")[0]})
                </button>
              ) : (
                <Link
                  href="/auth/sign-in"
                  onClick={() => setDrawerOpen(false)}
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
                className="flex h-10 w-full items-center justify-center gap-2 rounded-full border border-border-strong bg-charcoal text-xs font-medium text-warm-white"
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
