import type { ProviderKey } from "@/types/media";
import { sanitizeErrorMessage } from "@/lib/security/url-guard";

export interface ProviderLogEvent {
  id: string;
  requestId: string;
  provider: ProviderKey;
  routeKey: string;
  status: "success" | "error" | "circuit_open";
  statusCode?: number;
  latencyMs: number;
  fallbackUsed: boolean;
  cacheHit: boolean;
  error?: string;
  occurredAt: string;
}

const MAX_RECENT_EVENTS = 100;
const recentEvents: ProviderLogEvent[] = [];

export function recordProviderEvent(
  event: Omit<ProviderLogEvent, "id" | "occurredAt">
): ProviderLogEvent {
  const sanitized: ProviderLogEvent = {
    ...event,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    error: event.error ? sanitizeErrorMessage(event.error) : undefined,
    occurredAt: new Date().toISOString(),
  };

  recentEvents.unshift(sanitized);
  if (recentEvents.length > MAX_RECENT_EVENTS) {
    recentEvents.length = MAX_RECENT_EVENTS;
  }

  if (process.env.NODE_ENV !== "test") {
    const level = sanitized.status === "error" ? "warn" : "info";
    console[level](
      JSON.stringify({
        scope: "chinnuverse.provider",
        ...sanitized,
      })
    );
  }

  return sanitized;
}

export function getRecentProviderEvents(limit = 30): ProviderLogEvent[] {
  return recentEvents.slice(0, Math.max(1, Math.min(limit, MAX_RECENT_EVENTS)));
}

export function clearRecentProviderEventsForTest(): void {
  recentEvents.length = 0;
}
