"use client";

import React from "react";
import Link from "next/link";
import { Send, Shield } from "lucide-react";
import { ChinnuVerseLogo } from "@/components/brand/ChinnuVerseLogo";
import { triggerTelegramJoinModal } from "@/components/layout/TelegramJoinModal";
import { BRAND } from "@/lib/env.public";

export function SiteFooter() {
  return (
    <footer className="mt-4 w-full max-w-full overflow-x-clip border-t border-border bg-charcoal/75 sm:mt-8">
      <div className="mx-auto max-w-[1400px] px-4 py-8 sm:py-10 md:px-8">
        <div className="grid gap-10 md:grid-cols-[1.5fr_1fr_1fr_1fr]">
          {/* Brand & Creator */}
          <div className="space-y-4">
            <ChinnuVerseLogo variant="full" size="sm" />
            <p className="max-w-sm text-sm leading-relaxed text-muted">
              {BRAND.productPromise}
            </p>
            <div className="space-y-2 text-xs text-muted">
              <p>
                Creator:{" "}
                <span className="font-semibold text-warm-white">
                  {BRAND.creator}
                </span>
              </p>
              <div className="flex flex-wrap items-center gap-2.5">
                <a
                  href={BRAND.telegramUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border border-border bg-midnight px-3 py-1 text-warm-white/90 transition-colors hover:border-cinema-red/60 hover:text-gold"
                >
                  <Send className="h-3 w-3 text-cinema-red" />
                  {BRAND.telegramHandle}
                </a>
                <a
                  href={BRAND.telegramChannelUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border border-border bg-midnight px-3 py-1 text-warm-white/90 transition-colors hover:border-cinema-red/60 hover:text-gold"
                >
                  {BRAND.telegramChannelHandle}
                </a>
                <button
                  type="button"
                  onClick={() => triggerTelegramJoinModal()}
                  className="inline-flex items-center rounded-full border border-border-strong px-3 py-1 text-muted transition-colors hover:text-warm-white cursor-pointer"
                >
                  Community Banner
                </button>
              </div>
            </div>
          </div>

          {/* Column 1 */}
          <div className="space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-2">
              Explore
            </h2>
            <ul className="space-y-2 text-sm text-muted">
              <li>
                <Link href="/discover" className="hover:text-warm-white">
                  Discover
                </Link>
              </li>
              <li>
                <Link
                  href="/discover?type=movie"
                  className="hover:text-warm-white"
                >
                  Movies
                </Link>
              </li>
              <li>
                <Link
                  href="/discover?type=series"
                  className="hover:text-warm-white"
                >
                  TV Series
                </Link>
              </li>
              <li>
                <Link
                  href="/providers"
                  className="hover:text-warm-white"
                >
                  OTT
                </Link>
              </li>
              <li>
                <Link href="/live-tv" className="hover:text-warm-white">
                  Live TV
                </Link>
              </li>
              <li>
                <Link
                  href="/live-tv?category=Live+Sports"
                  className="hover:text-warm-white"
                >
                  Live Sports
                </Link>
              </li>
              <li>
                <Link href="/search" className="hover:text-warm-white">
                  Search
                </Link>
              </li>
              <li>
                <Link href="/design-system" className="hover:text-warm-white">
                  Design System
                </Link>
              </li>
            </ul>
          </div>

          {/* Column 2 */}
          <div className="space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-2">
              Library
            </h2>
            <ul className="space-y-2 text-sm text-muted">
              <li>
                <Link href="/watchlist" className="hover:text-warm-white">
                  Watchlist
                </Link>
              </li>
              <li>
                <Link
                  href="/continue-watching"
                  className="hover:text-warm-white"
                >
                  Continue Watching
                </Link>
              </li>
              <li>
                <Link href="/watched" className="hover:text-warm-white">
                  Watched History
                </Link>
              </li>
              <li>
                <Link href="/downloads" className="hover:text-warm-white">
                  Downloads
                </Link>
              </li>
              <li>
                <Link href="/profile" className="hover:text-warm-white">
                  Account & Settings
                </Link>
              </li>
            </ul>
          </div>

          {/* Column 3 */}
          <div className="space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-2">
              Platform
            </h2>
            <ul className="space-y-2 text-sm text-muted">
              <li>
                <Link href="/about" className="hover:text-warm-white">
                  About
                </Link>
              </li>
              <li>
                <Link href="/faq" className="hover:text-warm-white">
                  Help & FAQ
                </Link>
              </li>
              <li>
                <Link href="/terms" className="hover:text-warm-white">
                  Terms of Service
                </Link>
              </li>
              <li>
                <Link href="/privacy" className="hover:text-warm-white">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link href="/contact" className="hover:text-warm-white">
                  Contact
                </Link>
              </li>
              <li>
                <Link
                  href="/admin"
                  className="inline-flex items-center gap-1.5 text-gold/90 hover:text-gold"
                >
                  <Shield className="h-3.5 w-3.5" />
                  Admin Console
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-2 border-t border-border pt-6 text-xs text-muted-2 sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {new Date().getFullYear()} {BRAND.name} · Created by {BRAND.creator}
          </p>
        </div>
      </div>
    </footer>
  );
}
