"use client";

import React, { useEffect, useState } from "react";
import { Tv } from "lucide-react";
import { cn } from "@/lib/utils";

export interface LiveTvChannelLogoProps {
  name: string;
  logoUrl?: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SIZE_CLASSES = {
  sm: "h-10 w-14 rounded-lg",
  md: "h-24 w-full rounded-xl",
  lg: "h-12 w-16 rounded-xl",
} as const;

export function LiveTvChannelLogo({
  name,
  logoUrl,
  size = "md",
  className,
}: LiveTvChannelLogoProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [logoUrl]);

  const initial = (name.trim().charAt(0) || "T").toUpperCase();

  return (
    <div
      className={cn(
        "relative flex items-center justify-center overflow-hidden bg-gradient-to-br from-[#232631] via-[#181A22] to-[#111218] border border-white/10",
        SIZE_CLASSES[size],
        className
      )}
    >
      {logoUrl && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={logoUrl}
          alt={name}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className={cn(
            "object-contain p-2 transition-transform duration-300",
            size === "md" ? "max-h-20 max-w-[80%] group-hover:scale-105" : "h-full w-full p-1.5"
          )}
        />
      ) : (
        <div className="flex flex-col items-center justify-center gap-1 text-muted">
          <Tv className={cn(size === "sm" ? "h-4 w-4" : "h-6 w-6", "text-cinema-red/80")} />
          {size === "md" && (
            <span className="font-mono text-[10px] font-semibold tracking-wider text-muted/80 uppercase">
              {initial}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
