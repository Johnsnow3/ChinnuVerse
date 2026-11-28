import type { ProviderKey } from "@/types/media";

export type CircuitState = "closed" | "open" | "half_open";

export interface CircuitSnapshot {
  provider: ProviderKey;
  state: CircuitState;
  consecutiveFailures: number;
  openedAt?: string;
  cooldownRemainingMs: number;
  lastError?: string;
  lastSuccessAt?: string;
}

export class ProviderCircuitBreaker {
  private state: CircuitState = "closed";
  private consecutiveFailures = 0;
  private openedAtMs = 0;
  private lastError?: string;
  private lastSuccessAt?: string;

  constructor(
    public readonly provider: ProviderKey,
    private readonly failureThreshold = 3,
    private readonly cooldownMs = 30_000
  ) {}

  canAttempt(now = Date.now()): boolean {
    if (this.state === "closed") return true;
    if (this.state === "open") {
      if (now - this.openedAtMs >= this.cooldownMs) {
        this.state = "half_open";
        return true;
      }
      return false;
    }
    // half_open allows probe attempt
    return true;
  }

  recordSuccess(now = Date.now()): void {
    this.state = "closed";
    this.consecutiveFailures = 0;
    this.openedAtMs = 0;
    this.lastError = undefined;
    this.lastSuccessAt = new Date(now).toISOString();
  }

  recordFailure(errorMessage: string, now = Date.now()): void {
    this.lastError = errorMessage;
    if (this.state === "half_open") {
      this.state = "open";
      this.openedAtMs = now;
      this.consecutiveFailures = this.failureThreshold;
      return;
    }
    this.consecutiveFailures += 1;
    if (this.consecutiveFailures >= this.failureThreshold) {
      this.state = "open";
      this.openedAtMs = now;
    }
  }

  snapshot(now = Date.now()): CircuitSnapshot {
    const cooldownRemainingMs =
      this.state === "open"
        ? Math.max(0, this.cooldownMs - (now - this.openedAtMs))
        : 0;
    return {
      provider: this.provider,
      state: this.state,
      consecutiveFailures: this.consecutiveFailures,
      openedAt: this.openedAtMs
        ? new Date(this.openedAtMs).toISOString()
        : undefined,
      cooldownRemainingMs,
      lastError: this.lastError,
      lastSuccessAt: this.lastSuccessAt,
    };
  }

  reset(): void {
    this.state = "closed";
    this.consecutiveFailures = 0;
    this.openedAtMs = 0;
    this.lastError = undefined;
  }
}
