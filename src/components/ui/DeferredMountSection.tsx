"use client";

import React, { useEffect, useRef, useState } from "react";

export interface DeferredMountSectionProps {
  children: React.ReactNode;
  fallbackHeightClass?: string;
  rootMargin?: string;
}

/**
 * Defers mounting offscreen React subtrees and lazy-image DOM nodes until
 * the container approaches the viewport, cutting initial mobile DOM size,
 * image decode bursts, and hydration CPU spikes without hiding any content.
 */
export function DeferredMountSection({
  children,
  fallbackHeightClass = "min-h-[260px]",
  rootMargin = "360px 0px",
}: DeferredMountSectionProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    if (mounted) return;
    const el = hostRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setMounted(true);
      return;
    }

    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setMounted(true);
          obs.disconnect();
        }
      },
      { rootMargin }
    );

    obs.observe(el);
    return () => obs.disconnect();
  }, [mounted, rootMargin]);

  if (mounted) {
    return <>{children}</>;
  }

  return (
    <div
      ref={hostRef}
      aria-hidden="true"
      className={fallbackHeightClass}
    />
  );
}
