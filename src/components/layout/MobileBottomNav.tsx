"use client";

import React, { Suspense } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Download, Home, Radio, Search, Trophy, User } from "lucide-react";
import { cn } from "@/lib/utils";

interface BottomNavItem {
  key: "home" | "search" | "sports" | "live-tv" | "downloads" | "profile";
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  hasLiveDot?: boolean;
}

const BOTTOM_NAV_ITEMS: BottomNavItem[] = [
  { key: "home", label: "Home", href: "/", icon: Home },
  { key: "search", label: "Search", href: "/search", icon: Search },
  {
    key: "sports",
    label: "Sports",
    href: "/live-tv?category=Live+Sports",
    icon: Trophy,
  },
  {
    key: "live-tv",
    label: "Live TV",
    href: "/live-tv",
    icon: Radio,
    hasLiveDot: true,
  },
  { key: "downloads", label: "Downloads", href: "/downloads", icon: Download },
  { key: "profile", label: "Profile", href: "/profile", icon: User },
];

function MobileBottomNavInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const activeCategory = (searchParams.get("category") || "").toLowerCase();

  // Never cover dedicated VOD player or streaming partner player controls
  if (
    pathname?.startsWith("/watch/") ||
    /^\/providers\/[^/]+\/watch(?:\/|$)/.test(pathname || "")
  ) {
    return null;
  }

  const getIsActive = (key: BottomNavItem["key"]): boolean => {
    switch (key) {
      case "home":
        return pathname === "/";
      case "search":
        return pathname === "/search";
      case "sports":
        return (
          pathname === "/live-tv" &&
          (activeCategory === "live sports" || activeCategory === "sports")
        );
      case "live-tv":
        return (
          (pathname === "/live-tv" || Boolean(pathname?.startsWith("/live-tv/"))) &&
          activeCategory !== "live sports" &&
          activeCategory !== "sports"
        );
      case "downloads":
        return pathname === "/downloads";
      case "profile":
        return (
          pathname === "/profile" ||
          pathname?.startsWith("/profile/") ||
          pathname?.startsWith("/auth/") ||
          false
        );
    }
  };

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border/90 bg-midnight/95 backdrop-blur-lg md:hidden pb-[env(safe-area-inset-bottom)]"
    >
      <div className="mx-auto grid h-[66px] max-w-lg grid-cols-6 items-center px-1">
        {BOTTOM_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = getIsActive(item.key);

          return (
            <Link
              key={item.key}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "relative flex h-full min-h-11 flex-col items-center justify-center gap-1 rounded-xl px-1 text-[10px] font-medium transition-colors",
                isActive
                  ? "text-cinema-red"
                  : "text-muted hover:text-warm-white"
              )}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 h-0.5 w-7 rounded-full bg-cinema-red"
                />
              )}
              <span className="relative inline-flex items-center justify-center">
                <Icon
                  className={cn(
                    "h-5 w-5 transition-transform",
                    isActive && "scale-105"
                  )}
                />
                {item.hasLiveDot && (
                  <span
                    aria-hidden="true"
                    className="absolute -right-1.5 -top-0.5 h-2 w-2 rounded-full bg-cinema-red ring-2 ring-midnight"
                  />
                )}
              </span>
              <span
                className={cn(
                  "truncate leading-none tracking-tight",
                  isActive ? "font-semibold text-warm-white" : "text-muted"
                )}
              >
                {item.label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

export function MobileBottomNav() {
  return (
    <Suspense fallback={null}>
      <MobileBottomNavInner />
    </Suspense>
  );
}
