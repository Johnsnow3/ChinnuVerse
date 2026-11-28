import { NextRequest, NextResponse } from "next/server";
import { getResolvedSupabaseConfig, getSafeEnvDiagnostics } from "@/lib/env";
import { getMovieProviderService } from "@/lib/providers/service";

export const dynamic = "force-dynamic";

async function probeSupabaseAuth(): Promise<{
  reachable: boolean;
  latencyMs?: number;
  statusCode?: number;
}> {
  const cfg = getResolvedSupabaseConfig();
  if (!cfg.configured) return { reachable: false };

  const started = Date.now();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(`${cfg.url}/auth/v1/settings`, {
      headers: { apikey: cfg.anonKey },
      signal: controller.signal,
      cache: "no-store",
    });
    clearTimeout(timer);
    return {
      reachable: res.ok,
      latencyMs: Date.now() - started,
      statusCode: res.status,
    };
  } catch {
    return { reachable: false, latencyMs: Date.now() - started };
  }
}

export async function GET(request: NextRequest) {
  const probe = request.nextUrl.searchParams.get("probe") === "1";
  const envDiag = getSafeEnvDiagnostics();
  const providerService = getMovieProviderService();
  const diagnostics = providerService.getDiagnostics();

  let providers:
    | Record<
        "moviebox" | "jsmoviebox",
        { reachable: boolean; latencyMs?: number; statusCode?: number }
      >
    | undefined;
  let supabaseHealth:
    | { reachable: boolean; latencyMs?: number; statusCode?: number }
    | undefined;

  let overallStatus: "ok" | "degraded" = "ok";

  if (probe) {
    const [probed, sbProbe] = await Promise.all([
      providerService.probeProviders(),
      probeSupabaseAuth(),
    ]);
    providers = {
      moviebox: {
        reachable: probed.moviebox.healthy,
        latencyMs: probed.moviebox.latencyMs,
        statusCode: probed.moviebox.statusCode,
      },
      jsmoviebox: {
        reachable: probed.jsmoviebox.healthy,
        latencyMs: probed.jsmoviebox.latencyMs,
        statusCode: probed.jsmoviebox.statusCode,
      },
    };
    if (envDiag.supabaseConfigured) {
      supabaseHealth = sbProbe;
    }
    if (!probed.moviebox.healthy && !probed.jsmoviebox.healthy) {
      overallStatus = "degraded";
    }
  }

  return NextResponse.json(
    {
      ok: overallStatus === "ok",
      status: overallStatus,
      service: "chinnuverse",
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      checks: {
        ...envDiag,
        cache: diagnostics.cache,
        circuits: {
          moviebox: {
            state: diagnostics.circuits.moviebox.state,
            consecutiveFailures: diagnostics.circuits.moviebox.consecutiveFailures,
          },
          jsmoviebox: {
            state: diagnostics.circuits.jsmoviebox.state,
            consecutiveFailures: diagnostics.circuits.jsmoviebox.consecutiveFailures,
          },
        },
        ...(providers ? { providers } : {}),
        ...(supabaseHealth ? { supabase: supabaseHealth } : {}),
      },
    },
    {
      status: overallStatus === "ok" ? 200 : 503,
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    }
  );
}
