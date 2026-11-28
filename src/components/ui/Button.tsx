import React from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "ghost"
  | "outline"
  | "gold"
  | "danger";

export type ButtonSize = "sm" | "md" | "lg" | "icon";

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-cinema-red text-warm-white shadow-[var(--cv-shadow-red-glow)] hover:bg-cinema-red-hover active:scale-[0.98]",
  secondary:
    "border border-border-strong bg-charcoal text-warm-white hover:bg-charcoal-elevated hover:border-warm-white/25 active:scale-[0.98]",
  ghost:
    "bg-transparent text-muted hover:bg-charcoal-elevated hover:text-warm-white active:scale-[0.98]",
  outline:
    "border border-border bg-transparent text-warm-white hover:border-cinema-red/70 hover:bg-charcoal/70 active:scale-[0.98]",
  gold:
    "bg-gold text-midnight font-semibold hover:brightness-110 active:scale-[0.98]",
  danger:
    "border border-error/40 bg-error/15 text-error hover:bg-error/25 active:scale-[0.98]",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-9 px-3.5 text-xs",
  md: "h-10 px-5 text-sm",
  lg: "h-11 px-6 text-sm md:text-base",
  icon: "h-10 w-10 p-0",
};

export function buttonVariants({
  variant = "primary",
  size = "md",
  className,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
} = {}): string {
  return cn(
    "inline-flex items-center justify-center gap-2 rounded-full font-medium transition-all duration-150 select-none disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
    VARIANT_CLASSES[variant],
    SIZE_CLASSES[size],
    className
  );
}

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = "primary",
      size = "md",
      loading = false,
      disabled,
      className,
      children,
      type = "button",
      ...props
    },
    ref
  ) => {
    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        className={buttonVariants({ variant, size, className })}
        {...props}
      >
        {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        {children}
      </button>
    );
  }
);

Button.displayName = "Button";
