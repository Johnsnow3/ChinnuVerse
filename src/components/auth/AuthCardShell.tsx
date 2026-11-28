import React from "react";
import Link from "next/link";
import { ChinnuVerseLogo } from "@/components/brand/ChinnuVerseLogo";
import { BRAND } from "@/lib/env.public";

export function AuthCardShell({
  eyebrow,
  title,
  subtitle,
  children,
  footer,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="mx-auto flex min-h-[calc(100vh-14rem)] max-w-md flex-col justify-center px-4 py-12">
      <div className="rounded-3xl border border-border-strong bg-charcoal p-6 shadow-2xl sm:p-8 space-y-6">
        <div className="space-y-3 text-center">
          <div className="flex justify-center">
            <Link href="/" aria-label={BRAND.name}>
              <ChinnuVerseLogo variant="navbar" size="sm" />
            </Link>
          </div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-gold">
            {eyebrow}
          </p>
          <h1 className="text-2xl font-bold text-warm-white sm:text-3xl">
            {title}
          </h1>
          <p className="text-xs leading-relaxed text-muted sm:text-sm">
            {subtitle}
          </p>
        </div>

        {children}

        {footer && (
          <div className="border-t border-border pt-5 text-center text-xs text-muted">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
