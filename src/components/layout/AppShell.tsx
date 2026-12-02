"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { MotionConfig } from "framer-motion";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { GuestLibraryProvider } from "@/components/providers/GuestLibraryProvider";
import { OfflineBanner } from "@/components/ui/StateViews";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { AnnouncementBanner } from "@/components/layout/AnnouncementBanner";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { TelegramJoinModal } from "@/components/layout/TelegramJoinModal";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isWatchPage = Boolean(pathname?.startsWith("/watch/"));

  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <GuestLibraryProvider>
          <div className="flex min-h-screen flex-col bg-midnight text-warm-white">
            <OfflineBanner />
            <SiteHeader />
            <AnnouncementBanner />
            <main className={isWatchPage ? "min-w-0" : "min-w-0 flex-1"}>
              {children}
            </main>
            <SiteFooter />
            <TelegramJoinModal />
          </div>
        </GuestLibraryProvider>
      </ToastProvider>
    </MotionConfig>
  );
}
