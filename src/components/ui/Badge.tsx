import React from "react";
import { cn } from "@/lib/utils";

export type BadgeVariant =
  | "neutral"
  | "red"
  | "gold"
  | "success"
  | "outline";

const BADGE_CLASSES: Record<BadgeVariant, string> = {
  neutral: "bg-charcoal-elevated text-warm-white/90 border border-border",
  red: "bg-cinema-red text-warm-white border border-cinema-red",
  gold: "bg-gold/15 text-gold border border-gold/35",
  success: "bg-success/15 text-success border border-success/35",
  outline: "bg-midnight/80 text-muted border border-border-strong",
};

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

export function Badge({
  variant = "neutral",
  className,
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide uppercase",
        BADGE_CLASSES[variant],
        className
      )}
      {...props}
    >
      {children}
    </span>
  );
}
