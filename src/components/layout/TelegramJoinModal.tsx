"use client";

import React, { useEffect, useState } from "react";
import { Send, Sparkles, X, ExternalLink, MessageCircle } from "lucide-react";
import { ChinnuVerseLogo } from "@/components/brand/ChinnuVerseLogo";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { BRAND } from "@/lib/env.public";

const STORAGE_KEY = "chinnuverse_telegram_banner_dismissed_v1";
export const OPEN_TELEGRAM_MODAL_EVENT = "chinnuverse:open-telegram-modal";

export function triggerTelegramJoinModal(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(OPEN_TELEGRAM_MODAL_EVENT));
  }
}

export function TelegramJoinModal({
  defaultOpenForTest = false,
}: {
  defaultOpenForTest?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpenForTest);

  useEffect(() => {
    if (!defaultOpenForTest) {
      try {
        const seen = localStorage.getItem(STORAGE_KEY);
        if (!seen) {
          setOpen(true);
        }
      } catch {
        setOpen(true);
      }
    }

    const handleOpenEvent = () => setOpen(true);
    window.addEventListener(OPEN_TELEGRAM_MODAL_EVENT, handleOpenEvent);
    return () => {
      window.removeEventListener(OPEN_TELEGRAM_MODAL_EVENT, handleOpenEvent);
    };
  }, [defaultOpenForTest]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        dismiss();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  function dismiss() {
    setOpen(false);
    try {
      localStorage.setItem(STORAGE_KEY, "1");
    } catch {
      // Ignore storage failures
    }
  }

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="telegram-banner-title"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-midnight/85 p-4 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget) dismiss();
      }}
    >
      <div className="relative w-full max-w-lg overflow-hidden rounded-2xl border border-cinema-red/40 bg-charcoal p-6 shadow-[0_24px_80px_-16px_rgba(0,0,0,0.95),0_0_40px_-10px_rgba(201,29,46,0.35)] md:p-8">
        {/* Subtle Cinema Red top glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 h-48 w-72 -translate-x-1/2 rounded-full bg-cinema-red/20 blur-3xl"
        />

        <button
          type="button"
          aria-label="Close Telegram banner"
          onClick={dismiss}
          className="absolute right-4 top-4 inline-flex h-10 w-10 items-center justify-center rounded-full border border-border bg-midnight/80 text-muted transition-colors hover:border-border-strong hover:text-warm-white cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="relative space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="gold">
              <Sparkles className="h-3 w-3" />
              Official Telegram Community
            </Badge>
            <Badge variant="outline">By {BRAND.creator}</Badge>
          </div>

          <ChinnuVerseLogo variant="full" size="md" />

          <div className="space-y-2">
            <h2
              id="telegram-banner-title"
              className="text-2xl font-bold text-warm-white"
            >
              Join MovieBeastXZone on Telegram
            </h2>
            <p className="text-sm leading-relaxed text-muted">
              Get instant updates on new releases, curated drops, feature updates, and direct community support from{" "}
              <span className="font-medium text-warm-white">{BRAND.creator}</span>.
            </p>
          </div>

          <div className="flex flex-col gap-2.5 pt-1">
            <a
              href={BRAND.telegramChannelUrl}
              target="_blank"
              rel="noreferrer"
              onClick={dismiss}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-cinema-red px-5 text-sm font-semibold text-warm-white shadow-[var(--cv-shadow-red-glow)] transition-colors hover:bg-cinema-red-hover"
            >
              <Send className="h-4 w-4" />
              Join Channel ({BRAND.telegramChannelHandle})
              <ExternalLink className="h-3.5 w-3.5 opacity-80" />
            </a>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <a
                href={BRAND.telegramUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-border-strong bg-midnight px-4 text-xs font-medium text-warm-white transition-colors hover:border-gold/50 hover:text-gold"
              >
                <MessageCircle className="h-3.5 w-3.5 text-cinema-red" />
                Creator: {BRAND.telegramHandle}
              </a>

              <Button
                variant="secondary"
                size="md"
                onClick={dismiss}
                className="w-full text-xs"
              >
                Continue to ChinnuVerse
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
