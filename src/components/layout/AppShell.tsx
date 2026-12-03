"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { MotionConfig } from "framer-motion";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { GuestLibraryProvider } from "@/components/providers/GuestLibraryProvider";
import { OfflineBanner } from "@/components/ui/StateViews";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { MobileBottomNav } from "@/components/layout/MobileBottomNav";
import { AnnouncementBanner } from "@/components/layout/AnnouncementBanner";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { TelegramJoinModal } from "@/components/layout/TelegramJoinModal";
import { cn } from "@/lib/utils";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isWatchPage = Boolean(pathname?.startsWith("/watch/"));
  const isProviderWatchPage = /^\/providers\/[^/]+\/watch(?:\/|$)/.test(
    pathname ?? ""
  );

  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <GuestLibraryProvider>
          <div
            className={cn(
              "flex min-h-screen flex-col bg-midnight text-warm-white",
              !isWatchPage && !isProviderWatchPage && "cv-pb-bottom-nav"
            )}
          >
            {!isProviderWatchPage && (
              <>
                <OfflineBanner />
                <SiteHeader />
                <AnnouncementBanner />
              </>
            )}
            <main
              className={
                isWatchPage || isProviderWatchPage
                  ? "min-w-0 flex-1"
                  : "min-w-0 flex-1"
              }
            >
              {children}
            </main>
            {!isProviderWatchPage && (
              <>
                <SiteFooter />
                <MobileBottomNav />
                <TelegramJoinModal />
              </>
            )}
          </div>
        </GuestLibraryProvider>
      </ToastProvider>
    </MotionConfig>
  );
}
