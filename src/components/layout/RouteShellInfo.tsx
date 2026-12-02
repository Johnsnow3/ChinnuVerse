import React from "react";
import Link from "next/link";
import { ArrowLeft, Compass } from "lucide-react";

export interface RouteShellInfoProps {
  eyebrow: string;
  title: string;
  description: string;
  milestoneLabel: string;
}

export function RouteShellInfo({
  eyebrow,
  title,
  description,
  milestoneLabel,
}: RouteShellInfoProps) {
  return (
    <div className="mx-auto max-w-[1400px] px-4 py-12 md:px-8 md:py-16">
      <div className="rounded-2xl border border-border bg-charcoal p-8 md:p-12">
        <div className="inline-flex items-center gap-2 rounded-full border border-border-strong bg-midnight px-3.5 py-1 text-xs font-medium text-gold">
          <Compass className="h-3.5 w-3.5 text-cinema-red" />
          {eyebrow} · {milestoneLabel}
        </div>
        <h1 className="mt-4 text-3xl font-bold text-warm-white md:text-4xl">
          {title}
        </h1>
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted">
          {description}
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href="/"
            className="inline-flex h-10 items-center gap-2 rounded-full border border-border-strong bg-midnight px-5 text-sm font-medium text-warm-white transition-colors hover:border-warm-white/40"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Home
          </Link>
          <Link
            href="/api/health"
            className="inline-flex h-10 items-center gap-2 rounded-full bg-cinema-red px-5 text-sm font-medium text-warm-white transition-colors hover:bg-cinema-red-hover"
          >
            API Health
          </Link>
        </div>
      </div>
    </div>
  );
}
