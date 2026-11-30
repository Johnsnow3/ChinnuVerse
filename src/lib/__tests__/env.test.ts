import { afterEach, describe, expect, it } from "vitest";
import {
  getAdminBootstrapEmails,
  getResolvedSupabaseConfig,
  getSafeEnvDiagnostics,
  getServerEnv,
  resetServerEnvCacheForTest,
} from "../env";

describe("server env validation", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    resetServerEnvCacheForTest();
  });

  it("provides valid default provider URLs without requiring Supabase yet", () => {
    delete process.env.MOVIEBOX_API_BASE_URL;
    delete process.env.JSMOVIEBOX_API_BASE_URL;
    delete process.env.SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.SUPABASE_ANON_KEY;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    resetServerEnvCacheForTest();

    const env = getServerEnv();
    expect(env.MOVIEBOX_API_BASE_URL).toBe("https://movieboxapi.vercel.app");
    expect(env.JSMOVIEBOX_API_BASE_URL).toBe("https://jsmovieboxapi.vercel.app");

    const sb = getResolvedSupabaseConfig();
    expect(sb.configured).toBe(false);
    expect(sb.hasServiceRoleKey).toBe(false);
  });

  it("exposes only non-sensitive readiness flags in diagnostics", () => {
    process.env.SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_ANON_KEY = "anon-secret-placeholder";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-secret-placeholder";
    resetServerEnvCacheForTest();

    const diag = getSafeEnvDiagnostics();
    expect(diag.supabaseConfigured).toBe(true);
    expect(diag.supabaseServiceRoleConfigured).toBe(true);
    const serialized = JSON.stringify(diag);
    expect(serialized).not.toContain("anon-secret-placeholder");
    expect(serialized).not.toContain("service-role-secret-placeholder");
    expect(serialized).not.toContain("example.supabase.co");
  });

  it("parses comma-separated admin bootstrap emails case-insensitively", () => {
    process.env.ADMIN_BOOTSTRAP_EMAILS = " Admin@ChinnuVerse.dev , second@example.com ";
    resetServerEnvCacheForTest();
    expect(getAdminBootstrapEmails()).toEqual([
      "admin@chinnuverse.dev",
      "second@example.com",
    ]);
  });

  it("repairs lookalike or swapped provider hosts so JSMovieBox never silently routes to MovieBox or dead 404 domains", () => {
    process.env.JSMOVIEBOX_API_BASE_URL = "https://movieboxapi.vercel.app";
    process.env.MOVIEBOX_API_BASE_URL = "https://moviebox.vercel.app";
    resetServerEnvCacheForTest();

    const env = getServerEnv();
    expect(env.JSMOVIEBOX_API_BASE_URL).toBe("https://jsmovieboxapi.vercel.app");
    expect(env.MOVIEBOX_API_BASE_URL).toBe("https://movieboxapi.vercel.app");

    const diag = getSafeEnvDiagnostics();
    expect(diag.jsmovieboxHost).toBe("https://jsmovieboxapi.vercel.app");
    expect(diag.movieboxHost).toBe("https://movieboxapi.vercel.app");
    expect(diag.configWarnings.length).toBe(2);

    process.env.JSMOVIEBOX_API_BASE_URL = "https://jsmoviebox.vercel.app";
    resetServerEnvCacheForTest();
    expect(getServerEnv().JSMOVIEBOX_API_BASE_URL).toBe(
      "https://jsmovieboxapi.vercel.app"
    );
  });
});
