"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Film, RefreshCw, WifiOff } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

export function EmptyState({
  title,
  description,
  actionHref = "/discover",
  actionLabel = "Browse Catalog",
  onAction,
  icon,
  className,
}: {
  title: string;
  description: string;
  actionHref?: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-2xl border border-border bg-charcoal/70 px-6 py-14 text-center",
        className
      )}
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-full border border-border-strong bg-midnight text-gold">
        {icon ?? <Film className="h-5 w-5 text-cinema-red" />}
      </div>
      <h3 className="mt-4 text-lg font-semibold text-warm-white">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm leading-relaxed text-muted">
        {description}
      </p>
      {onAction ? (
        <Button onClick={onAction} variant="primary" size="md" className="mt-5">
          {actionLabel}
        </Button>
      ) : (
        <Link
          href={actionHref}
          className={buttonVariants({ variant: "primary", size: "md", className: "mt-5" })}
        >
          {actionLabel}
        </Link>
      )}
    </div>
  );
}

export function ErrorState({
  title = "Something went wrong",
  description = "We could not load this content right now. Please try again.",
  onRetry,
  retryLabel = "Retry",
  secondaryHref,
  secondaryLabel,
  className,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
  retryLabel?: string;
  secondaryHref?: string;
  secondaryLabel?: string;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center rounded-2xl border border-error/30 bg-charcoal/80 px-6 py-12 text-center",
        className
      )}
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-full border border-error/40 bg-error/10 text-error">
        <AlertTriangle className="h-5 w-5" />
      </div>
      <h3 className="mt-4 text-lg font-semibold text-warm-white">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm leading-relaxed text-muted">
        {description}
      </p>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
        {onRetry && (
          <Button onClick={onRetry} variant="primary" size="md">
            <RefreshCw className="h-4 w-4" />
            {retryLabel}
          </Button>
        )}
        {secondaryHref && secondaryLabel && (
          <Link
            href={secondaryHref}
            className={buttonVariants({ variant: "secondary", size: "md" })}
          >
            {secondaryLabel}
          </Link>
        )}
      </div>
    </div>
  );
}

export function OfflineBanner() {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const sync = () => setOffline(!navigator.onLine);
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);

  if (!offline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="border-b border-warning/35 bg-charcoal-elevated px-4 py-2 text-center text-xs text-warm-white"
    >
      <span className="inline-flex items-center gap-2">
        <WifiOff className="h-3.5 w-3.5 text-gold" />
        You appear to be offline. Cached library views remain available, while live catalog and streaming require a connection.
      </span>
    </div>
  );
}
