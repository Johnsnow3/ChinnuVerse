"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { cn } from "@/lib/utils";
import type { CastMember } from "@/types/media";

function PersonAvatar({
  name,
  avatarUrl,
}: {
  name: string;
  avatarUrl?: string;
}) {
  const [imgErr, setImgErr] = useState(false);

  if (!avatarUrl || imgErr) {
    return (
      <div className="flex h-full w-full items-center justify-center font-display text-sm sm:text-base font-bold text-muted">
        {name.slice(0, 2).toUpperCase()}
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={avatarUrl}
      alt={name}
      loading="lazy"
      decoding="async"
      onError={() => setImgErr(true)}
      className="h-full w-full object-cover object-top"
    />
  );
}

/**
 * Automatically scrolling Cast & Crew marquee matching Reference Image 4.
 * Separates Cast (staffType !== 2) and Crew (staffType === 2) from verified metadata,
 * pauses on hover, touch, focus, hidden tab, or manual toggle, and falls back to
 * static horizontal scrolling under prefers-reduced-motion.
 */
export function CastAndCrewStrip({ cast }: { cast: CastMember[] }) {
  const [activeTab, setActiveTab] = useState<"cast" | "crew">("cast");
  const [manualPaused, setManualPaused] = useState(false);
  const [touchPaused, setTouchPaused] = useState(false);
  const [tabHidden, setTabHidden] = useState(false);
  const [activeCardIdx, setActiveCardIdx] = useState(0);
  const resumeTimerRef = useRef<number | null>(null);

  const castMembers = useMemo(
    () => cast.filter((p) => p.staffType !== 2).slice(0, 18),
    [cast]
  );
  const crewMembers = useMemo(
    () => cast.filter((p) => p.staffType === 2).slice(0, 18),
    [cast]
  );

  // Switch automatically to crew only if cast is empty and crew exists
  useEffect(() => {
    if (castMembers.length === 0 && crewMembers.length > 0) {
      setActiveTab("crew");
    }
  }, [castMembers.length, crewMembers.length]);

  // Pause CSS marquee safely when tab is backgrounded
  useEffect(() => {
    const onVis = () => {
      setTabHidden(document.visibilityState === "hidden");
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      if (resumeTimerRef.current) window.clearTimeout(resumeTimerRef.current);
    };
  }, []);

  if (cast.length === 0) return null;

  const activeList = activeTab === "cast" ? castMembers : crewMembers;
  const shouldLoop = activeList.length >= 4;
  const isPaused = manualPaused || touchPaused || tabHidden;
  const durationSec = Math.max(24, activeList.length * 4.2);

  const handleTouchStart = () => {
    if (resumeTimerRef.current) {
      window.clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
    setTouchPaused(true);
  };

  const handleTouchEnd = () => {
    if (resumeTimerRef.current) {
      window.clearTimeout(resumeTimerRef.current);
    }
    resumeTimerRef.current = window.setTimeout(() => {
      setTouchPaused(false);
    }, 1800);
  };

  const renderCard = (
    person: CastMember,
    idx: number,
    isDecorativeClone: boolean
  ) => {
    const highlighted = !isDecorativeClone && idx === activeCardIdx;
    return (
      <div
        key={`${isDecorativeClone ? "clone" : "primary"}-${activeTab}-${person.staffId}-${idx}`}
        aria-hidden={isDecorativeClone || undefined}
        tabIndex={isDecorativeClone ? -1 : 0}
        onFocus={
          isDecorativeClone ? undefined : () => setActiveCardIdx(idx)
        }
        onClick={
          isDecorativeClone ? undefined : () => setActiveCardIdx(idx)
        }
        className={cn(
          "w-[116px] sm:w-[132px] shrink-0 rounded-xl border bg-[#141418] p-3 text-center transition-all focus:outline-none",
          highlighted
            ? "border-cinema-red shadow-[0_0_20px_-6px_rgba(201,29,46,0.55)]"
            : "border-white/10 hover:border-cinema-red/70 hover:shadow-[0_0_18px_-6px_rgba(201,29,46,0.4)] focus-visible:border-cinema-red"
        )}
      >
        <div className="mx-auto h-14 w-14 sm:h-16 sm:w-16 overflow-hidden rounded-full border border-white/15 bg-midnight">
          <PersonAvatar name={person.name} avatarUrl={person.avatarUrl} />
        </div>
        <p className="mt-2.5 truncate text-xs sm:text-[13px] font-semibold text-warm-white">
          {person.name}
        </p>
        <p className="mt-0.5 truncate text-[11px] text-muted">
          {person.role}
        </p>
      </div>
    );
  };

  return (
    <section
      aria-label="Cast and crew"
      className="space-y-4 overflow-hidden"
    >
      {/* Header with Red Accent + Cast / Crew Pills + Accessible Pause Control */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="h-5 w-1 shrink-0 rounded-full bg-cinema-red sm:h-6"
            />
            <h2 className="font-display text-lg font-bold tracking-tight text-warm-white sm:text-xl md:text-2xl">
              Cast &amp; Crew
            </h2>
          </div>

          <div
            role="tablist"
            aria-label="Cast or crew view"
            className="flex items-center gap-1.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "cast"}
              onClick={() => {
                setActiveTab("cast");
                setActiveCardIdx(0);
              }}
              className={cn(
                "rounded-full px-4 py-1.5 text-xs font-semibold transition-all cursor-pointer",
                activeTab === "cast"
                  ? "bg-cinema-red text-white shadow-[var(--cv-shadow-red-glow)]"
                  : "border border-border-strong bg-charcoal text-muted hover:text-warm-white"
              )}
            >
              Cast
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "crew"}
              onClick={() => {
                setActiveTab("crew");
                setActiveCardIdx(0);
              }}
              className={cn(
                "rounded-full px-4 py-1.5 text-xs font-semibold transition-all cursor-pointer",
                activeTab === "crew"
                  ? "bg-cinema-red text-white shadow-[var(--cv-shadow-red-glow)]"
                  : "border border-border-strong bg-charcoal text-muted hover:text-warm-white"
              )}
            >
              Crew
            </button>
          </div>
        </div>

        {shouldLoop && (
          <button
            type="button"
            aria-pressed={manualPaused}
            aria-label={
              manualPaused ? "Resume Cast & Crew movement" : "Pause Cast & Crew movement"
            }
            onClick={() => setManualPaused((p) => !p)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border-strong bg-charcoal text-warm-white/85 transition-colors hover:border-cinema-red cursor-pointer"
          >
            {manualPaused ? (
              <Play className="h-3.5 w-3.5 fill-current" />
            ) : (
              <Pause className="h-3.5 w-3.5" />
            )}
          </button>
        )}
      </div>

      {/* Carousel / Static Fallback Strip */}
      {activeList.length === 0 ? (
        <div className="rounded-xl border border-border bg-charcoal/50 p-4 text-xs sm:text-sm text-muted">
          No {activeTab} credits were listed for this title by the catalog provider.
        </div>
      ) : !shouldLoop ? (
        <div className="no-scrollbar flex gap-3 overflow-x-auto pb-1">
          {activeList.map((person, idx) => renderCard(person, idx, false))}
        </div>
      ) : (
        <div
          key={`track-${activeTab}`}
          className="cv-marquee-viewport relative overflow-hidden"
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchEnd}
        >
          {/* Edge fades */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 z-10 w-6 bg-gradient-to-r from-midnight to-transparent"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 z-10 w-6 bg-gradient-to-l from-midnight to-transparent"
          />

          <div
            className="cv-marquee-track gap-3 pb-1 motion-reduce:overflow-x-auto motion-reduce:no-scrollbar"
            data-paused={isPaused ? "true" : "false"}
            style={
              {
                "--cv-marquee-duration": `${durationSec}s`,
              } as React.CSSProperties
            }
          >
            {activeList.map((person, idx) => renderCard(person, idx, false))}
            {activeList.map((person, idx) => renderCard(person, idx, true))}
          </div>
        </div>
      )}

      {/* Compact pagination indicators */}
      {shouldLoop && (
        <div
          aria-hidden="true"
          className="flex items-center justify-center gap-1.5 pt-0.5"
        >
          {Array.from({ length: Math.min(4, activeList.length) }).map((_, idx) => (
            <span
              key={idx}
              className={cn(
                "h-1.5 w-1.5 rounded-full transition-colors",
                idx === activeCardIdx % Math.min(4, activeList.length)
                  ? "bg-cinema-red shadow-[0_0_8px_rgba(201,29,46,0.8)]"
                  : "bg-white/25"
              )}
            />
          ))}
        </div>
      )}
    </section>
  );
}
