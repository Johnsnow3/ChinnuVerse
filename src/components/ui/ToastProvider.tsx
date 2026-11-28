"use client";

import React, { createContext, useCallback, useContext, useState } from "react";
import { AlertCircle, CheckCircle2, Info, X, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";

export type ToastTone = "info" | "success" | "warning" | "error";

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  tone?: ToastTone;
}

interface ToastContextValue {
  toast: (item: Omit<ToastItem, "id"> & { durationMs?: number }) => string;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const TONE_STYLES: Record<ToastTone, { border: string; icon: React.ReactNode }> = {
  info: {
    border: "border-border-strong",
    icon: <Info className="h-4 w-4 text-warm-white shrink-0" />,
  },
  success: {
    border: "border-success/45",
    icon: <CheckCircle2 className="h-4 w-4 text-success shrink-0" />,
  },
  warning: {
    border: "border-gold/50",
    icon: <AlertTriangle className="h-4 w-4 text-gold shrink-0" />,
  },
  error: {
    border: "border-error/50",
    icon: <AlertCircle className="h-4 w-4 text-error shrink-0" />,
  },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    ({
      durationMs = 3600,
      tone = "info",
      ...rest
    }: Omit<ToastItem, "id"> & { durationMs?: number }) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setItems((prev) => [...prev.slice(-3), { id, tone, ...rest }]);
      if (durationMs > 0) {
        setTimeout(() => {
          setItems((prev) => prev.filter((item) => item.id !== id));
        }, durationMs);
      }
      return id;
    },
    []
  );

  return (
    <ToastContext.Provider value={{ toast, dismissToast }}>
      {children}
      <div
        aria-live="polite"
        aria-label="Notifications"
        className="pointer-events-none fixed bottom-4 right-4 z-[70] flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2.5 sm:bottom-6 sm:right-6"
      >
        {items.map((item) => {
          const style = TONE_STYLES[item.tone ?? "info"];
          return (
            <div
              key={item.id}
              role="status"
              className={cn(
                "pointer-events-auto flex items-start gap-3 rounded-xl border bg-charcoal/95 p-3.5 text-warm-white shadow-2xl backdrop-blur-md",
                style.border
              )}
            >
              <div className="mt-0.5">{style.icon}</div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium leading-snug text-warm-white">
                  {item.title}
                </p>
                {item.description && (
                  <p className="mt-0.5 text-xs leading-relaxed text-muted">
                    {item.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismissToast(item.id)}
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-charcoal-elevated hover:text-warm-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return {
      toast: () => "noop",
      dismissToast: () => {},
    };
  }
  return ctx;
}
