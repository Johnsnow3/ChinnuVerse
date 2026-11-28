"use client";

import React, { useEffect } from "react";
import { Keyboard, X } from "lucide-react";

const SHORTCUTS = [
  { keys: "Space / K", action: "Play or pause" },
  { keys: "← / →", action: "Seek backward / forward 10s" },
  { keys: "↑ / ↓", action: "Volume up / down 10%" },
  { keys: "M", action: "Mute / unmute" },
  { keys: "F", action: "Toggle fullscreen" },
  { keys: "C", action: "Toggle captions" },
  { keys: "Esc", action: "Close menus or dialogs" },
];

export function PlayerHelpModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Player keyboard shortcuts"
      className="fixed inset-0 z-[75] flex items-center justify-center bg-midnight/85 p-4 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-border-strong bg-charcoal p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-border pb-3">
          <h2 className="inline-flex items-center gap-2 text-base font-semibold text-warm-white">
            <Keyboard className="h-4 w-4 text-cinema-red" />
            Keyboard Shortcuts
          </h2>
          <button
            type="button"
            aria-label="Close shortcuts help"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border bg-midnight text-warm-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <dl className="mt-4 divide-y divide-border/70 text-sm">
          {SHORTCUTS.map((item) => (
            <div
              key={item.keys}
              className="flex items-center justify-between py-2.5"
            >
              <dt className="text-muted">{item.action}</dt>
              <dd>
                <kbd className="rounded-md border border-border-strong bg-midnight px-2.5 py-1 font-mono text-xs text-warm-white">
                  {item.keys}
                </kbd>
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
