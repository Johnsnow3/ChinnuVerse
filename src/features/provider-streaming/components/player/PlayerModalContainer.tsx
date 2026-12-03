"use client";

import React, { useEffect, useRef } from "react";
import { X } from "lucide-react";

interface PlayerModalContainerProps {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidthClass?: string;
}

export function PlayerModalContainer({
  title,
  onClose,
  children,
  maxWidthClass = "max-w-[540px]",
}: PlayerModalContainerProps) {
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    closeBtnRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      previouslyFocused?.focus?.();
    };
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="absolute inset-0 z-40 flex items-center justify-center bg-black/70 p-3 sm:p-5 backdrop-blur-xs"
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`relative flex w-full ${maxWidthClass} max-h-[88dvh] flex-col overflow-hidden rounded-3xl border border-white/12 bg-[#161619]/96 text-white shadow-2xl`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative flex items-center justify-center px-5 pt-4 pb-2 shrink-0">
          <h2 className="text-base sm:text-lg font-semibold text-white">
            {title}
          </h2>
          <button
            ref={closeBtnRef}
            type="button"
            aria-label={`Close ${title} dialog`}
            onClick={onClose}
            className="absolute right-4 top-3.5 inline-flex h-8 w-8 items-center justify-center rounded-full text-white/65 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 pb-5 pt-1 sm:px-5">
          {children}
        </div>
      </div>
    </div>
  );
}
