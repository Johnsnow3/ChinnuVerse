"use client";

import React, { useEffect, useState } from "react";
import { Check, Link2, Share2 } from "lucide-react";
import { useToast } from "@/components/ui/ToastProvider";
import { getPublicAppUrl } from "@/lib/env.public";
import { cn } from "@/lib/utils";

export interface ShareRowProps {
  title: string;
  canonicalPath: string;
  description?: string;
  className?: string;
}

/**
 * Compact canonical-URL share bar matching Reference Image 3.
 * Only shares public page URLs (never signed stream/download endpoints).
 */
export function ShareRow({
  title,
  canonicalPath,
  description,
  className,
}: ShareRowProps) {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);
  const [canNativeShare, setCanNativeShare] = useState(false);
  const [shareUrl, setShareUrl] = useState(() => {
    const base = getPublicAppUrl().replace(/\/+$/, "");
    return `${base}${canonicalPath.startsWith("/") ? canonicalPath : `/${canonicalPath}`}`;
  });

  useEffect(() => {
    setCanNativeShare(typeof navigator?.share === "function");
    if (typeof window !== "undefined") {
      const origin = window.location.origin;
      setShareUrl(
        `${origin}${canonicalPath.startsWith("/") ? canonicalPath : `/${canonicalPath}`}`
      );
    }
  }, [canonicalPath]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      toast({
        title: "Link copied",
        description: title,
        tone: "success",
      });
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({
        title: "Copy failed — use address bar",
        description: shareUrl,
        tone: "info",
      });
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator?.share !== "function") {
      await handleCopy();
      return;
    }
    try {
      await navigator.share({
        title,
        text: description || `Watch ${title} on ChinnuVerse`,
        url: shareUrl,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      await handleCopy();
    }
  };

  const encUrl = encodeURIComponent(shareUrl);
  const encText = encodeURIComponent(`${title} on ChinnuVerse`);

  const destinations = [
    {
      name: "Share on X",
      href: `https://twitter.com/intent/tweet?url=${encUrl}&text=${encText}`,
      glyph: (
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current" aria-hidden="true">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      ),
    },
    {
      name: "Share on Facebook",
      href: `https://www.facebook.com/sharer/sharer.php?u=${encUrl}`,
      glyph: (
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current" aria-hidden="true">
          <path d="M13.5 9H16l.5-3h-3V4.5c0-.9.3-1.5 1.6-1.5H16.5V.2C16.2.1 15.1 0 13.8 0 11.1 0 9.3 1.7 9.3 4.7V6H6.5v3h2.8v9h4.2V9Z" />
        </svg>
      ),
    },
    {
      name: "Share on WhatsApp",
      href: `https://wa.me/?text=${encText}%20${encUrl}`,
      glyph: (
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current" aria-hidden="true">
          <path d="M12.03 2a9.9 9.9 0 0 0-8.5 14.95L2 22l5.2-1.36A9.92 9.92 0 1 0 12.03 2Zm5.46 13.97c-.23.65-1.34 1.24-1.85 1.31-.47.07-1.07.1-1.73-.11-.4-.13-.91-.3-1.56-.58-2.75-1.19-4.54-3.98-4.68-4.16-.14-.19-1.12-1.49-1.12-2.84 0-1.35.71-2.01.96-2.29.25-.27.55-.34.73-.34h.52c.17 0 .39-.06.61.47.23.54.78 1.9.85 2.04.07.14.11.3.02.49-.09.19-.14.3-.27.46-.14.16-.29.36-.41.48-.14.14-.28.29-.12.56.16.27.71 1.17 1.52 1.89 1.04.93 1.92 1.22 2.2 1.35.27.14.43.11.59-.07.16-.18.68-.79.86-1.06.18-.27.36-.23.61-.14.25.09 1.6.75 1.87.89.27.14.45.2.52.32.07.12.07.67-.16 1.32Z" />
        </svg>
      ),
    },
    {
      name: "Share on Telegram",
      href: `https://t.me/share/url?url=${encUrl}&text=${encText}`,
      glyph: (
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current" aria-hidden="true">
          <path d="M21.9 4.6 18.7 19.6c-.2 1-.9 1.3-1.8.8l-4.9-3.6-2.4 2.3c-.3.3-.5.5-1 .5l.3-5 9.1-8.2c.4-.3-.1-.5-.6-.2L6.1 13.3 1.3 11.8c-1-.3-1-1 .2-1.5L20.4 3c.9-.3 1.7.2 1.5 1.6Z" />
        </svg>
      ),
    },
    {
      name: "Share on Reddit",
      href: `https://www.reddit.com/submit?url=${encUrl}&title=${encText}`,
      glyph: (
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current" aria-hidden="true">
          <path d="M14.2 15.8c-.6.6-1.6.8-2.2.8-.6 0-1.6-.2-2.2-.8a.5.5 0 1 1 .7-.7c.4.4 1.1.5 1.5.5s1.1-.1 1.5-.5a.5.5 0 0 1 .7.7ZM9.7 13a1.1 1.1 0 1 0 0-2.2 1.1 1.1 0 0 0 0 2.2Zm4.6 0a1.1 1.1 0 1 0 0-2.2 1.1 1.1 0 0 0 0 2.2Zm6.7-1a2 2 0 0 1-.8 1.6c0 .2.1.4.1.6 0 3.1-3.6 5.6-8 5.6s-8-2.5-8-5.6c0-.2 0-.4.1-.6A2 2 0 0 1 3 12a2 2 0 0 1 3.4-1.4c1.3-.9 3-1.5 4.9-1.6l.9-4.3a.5.5 0 0 1 .6-.4l3 .6a1.4 1.4 0 1 1-.2 1l-2.5-.5-.8 3.6c1.9.1 3.6.7 4.9 1.6A2 2 0 0 1 21 12Z" />
        </svg>
      ),
    },
  ];

  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-[#121216]/90 px-4 py-2.5",
        className
      )}
    >
      <div className="flex items-center gap-2 text-xs font-medium text-warm-white/90">
        <Share2 className="h-4 w-4 text-muted" aria-hidden="true" />
        <span>Share</span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {destinations.map((dest) => (
          <a
            key={dest.name}
            href={dest.href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={dest.name}
            title={dest.name}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border-strong bg-charcoal text-warm-white/85 transition-colors hover:border-cinema-red/70 hover:text-white"
          >
            {dest.glyph}
          </a>
        ))}

        {canNativeShare && (
          <button
            type="button"
            onClick={() => void handleNativeShare()}
            aria-label="Share via device menu"
            title="Native share"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border-strong bg-charcoal text-warm-white/85 transition-colors hover:border-cinema-red/70 hover:text-white cursor-pointer"
          >
            <Share2 className="h-3.5 w-3.5" />
          </button>
        )}

        <button
          type="button"
          onClick={() => void handleCopy()}
          aria-label="Copy link"
          title={copied ? "Link copied" : "Copy link"}
          className={cn(
            "inline-flex h-9 w-9 items-center justify-center rounded-full border transition-colors cursor-pointer",
            copied
              ? "border-success/60 bg-success/15 text-success"
              : "border-border-strong bg-charcoal text-warm-white/85 hover:border-cinema-red/70 hover:text-white"
          )}
        >
          {copied ? <Check className="h-4 w-4" /> : <Link2 className="h-4 w-4" />}
        </button>
      </div>
    </div>
  );
}
