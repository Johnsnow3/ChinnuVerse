import type { z } from "zod";
import { sanitizeErrorMessage } from "@/lib/security/url-guard";

export class ProviderUpstreamError extends Error {
  constructor(
    message: string,
    public readonly statusCode?: number,
    public readonly retryable = true
  ) {
    super(sanitizeErrorMessage(message));
    this.name = "ProviderUpstreamError";
  }
}

export interface FetchJsonOptions {
  timeoutMs?: number;
  maxRetries?: number;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

/**
 * Bounded upstream JSON fetch with timeout, one jittered retry for transient failures,
 * and strict Zod validation.
 */
export async function fetchValidatedUpstream<T>(
  url: string,
  schema: z.ZodType<T>,
  options: FetchJsonOptions = {}
): Promise<{ data: T; statusCode: number; latencyMs: number }> {
  const timeoutMs = options.timeoutMs ?? 8000;
  const maxRetries = options.maxRetries ?? 1;
  const fetchFn = options.fetchImpl ?? fetch;
  const started = Date.now();

  let lastErr: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (options.signal?.aborted) {
      throw new ProviderUpstreamError("Request aborted", undefined, false);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const onExternalAbort = () => controller.abort();
    options.signal?.addEventListener("abort", onExternalAbort, { once: true });

    try {
      const response = await fetchFn(url, {
        method: "GET",
        signal: controller.signal,
        cache: "no-store",
        headers: {
          Accept: "application/json",
          "User-Agent": "ChinnuVerse-Server/1.0",
        },
      });

      const rawText = await response.text();
      let json: unknown;
      try {
        json = JSON.parse(rawText);
      } catch {
        throw new ProviderUpstreamError(
          `Invalid JSON response (HTTP ${response.status})`,
          response.status,
          isRetryableStatus(response.status)
        );
      }

      if (!response.ok) {
        const apiErrorMsg =
          typeof json === "object" &&
          json !== null &&
          "error" in json &&
          typeof (json as { error?: unknown }).error === "string"
            ? (json as { error: string }).error
            : `HTTP ${response.status}`;

        // Upstream returns HTTP 500 wrapping 400 for invalid subjectId — do not waste retries on 400 payloads
        const upstreamWrapped400 = apiErrorMsg.includes("status: 400");
        throw new ProviderUpstreamError(
          `Upstream error: ${apiErrorMsg}`,
          response.status,
          !upstreamWrapped400 && isRetryableStatus(response.status)
        );
      }

      const parsed = schema.safeParse(json);
      if (!parsed.success) {
        throw new ProviderUpstreamError(
          `Upstream schema mismatch: ${parsed.error.issues
            .slice(0, 2)
            .map((i) => `${i.path.join(".")}:${i.message}`)
            .join(", ")}`,
          response.status,
          false
        );
      }

      return {
        data: parsed.data,
        statusCode: response.status,
        latencyMs: Date.now() - started,
      };
    } catch (err) {
      lastErr = err;
      const retryable =
        err instanceof ProviderUpstreamError
          ? err.retryable
          : !(err instanceof Error && err.name === "AbortError" && options.signal?.aborted);

      if (attempt < maxRetries && retryable) {
        const jitter = 150 + Math.floor(Math.random() * 200);
        await sleep(jitter * (attempt + 1));
        continue;
      }
      break;
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", onExternalAbort);
    }
  }

  if (lastErr instanceof ProviderUpstreamError) {
    throw lastErr;
  }
  const msg =
    lastErr instanceof Error ? lastErr.message : "Upstream request failed";
  throw new ProviderUpstreamError(msg, undefined, true);
}
