import React from "react";
import type { CastMember } from "@/types/media";

export function CastAndCrewStrip({ cast }: { cast: CastMember[] }) {
  if (cast.length === 0) return null;

  return (
    <section aria-label="Cast and crew" className="space-y-4">
      <h2 className="text-xl font-semibold text-warm-white md:text-2xl">
        Cast & Crew
      </h2>
      <div className="no-scrollbar -mx-4 flex gap-3.5 overflow-x-auto px-4 pb-2 md:mx-0 md:px-0">
        {cast.slice(0, 16).map((person) => (
          <div
            key={`${person.staffId}-${person.role}`}
            className="w-32 shrink-0 rounded-xl border border-border bg-charcoal p-2.5 sm:w-36"
          >
            <div className="aspect-square w-full overflow-hidden rounded-lg bg-midnight">
              {person.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={person.avatarUrl}
                  alt={person.name}
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center font-display text-lg font-bold text-muted">
                  {person.name.slice(0, 2).toUpperCase()}
                </div>
              )}
            </div>
            <p className="mt-2 truncate text-xs font-semibold text-warm-white">
              {person.name}
            </p>
            <p className="truncate text-[11px] text-muted">{person.role}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
