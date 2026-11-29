import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { resolvePublicOrigin } from "../request-origin";
import { GET as authCallbackGet } from "@/app/auth/callback/route";
import { updateSupabaseSession } from "@/lib/supabase/middleware";

describe("resolvePublicOrigin & proxy-safe auth redirects", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.APP_BASE_URL;
    delete process.env.NEXT_PUBLIC_APP_URL;
    delete process.env.SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.SUPABASE_ANON_KEY;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("ignores 0.0.0.0:8080 nextUrl.origin in favor of x-forwarded-host and x-forwarded-proto", () => {
    const req = new NextRequest(
      "https://0.0.0.0:8080/auth/callback?error_description=Email+link+is+invalid+or+has+expired",
      {
        headers: {
          "x-forwarded-host": "chinnuverse-production.up.railway.app",
          "x-forwarded-proto": "https",
        },
      }
    );

    expect(resolvePublicOrigin(req)).toBe(
      "https://chinnuverse-production.up.railway.app"
    );
  });

  it("prefers canonical non-local APP_BASE_URL over spoofed proxy headers", () => {
    process.env.APP_BASE_URL = "https://chinnuverse.up.railway.app/";

    const req = new NextRequest("https://0.0.0.0:8080/auth/callback", {
      headers: {
        "x-forwarded-host": "evil.attacker.invalid",
        "x-forwarded-proto": "https",
      },
    });

    expect(resolvePublicOrigin(req)).toBe("https://chinnuverse.up.railway.app");
  });

  it("preserves localhost origin during local development", () => {
    process.env.APP_BASE_URL = "https://chinnuverse.up.railway.app";

    const req = new NextRequest("http://0.0.0.0:3000/auth/callback", {
      headers: {
        host: "localhost:3000",
      },
    });

    expect(resolvePublicOrigin(req)).toBe("http://localhost:3000");
  });

  it("skips localhost APP_BASE_URL when serving requests for a live Railway host", () => {
    process.env.APP_BASE_URL = "http://localhost:3000";

    const req = new NextRequest("http://0.0.0.0:8080/auth/callback", {
      headers: {
        host: "chinnuverse-production.up.railway.app",
        "x-forwarded-proto": "https",
      },
    });

    expect(resolvePublicOrigin(req)).toBe(
      "https://chinnuverse-production.up.railway.app"
    );
  });

  it("redirects /auth/callback errors and /admin middleware guards to public origin rather than 0.0.0.0", async () => {
    process.env.APP_BASE_URL = "https://chinnuverse-production.up.railway.app";

    const callbackReq = new NextRequest(
      "https://0.0.0.0:8080/auth/callback?error_description=Email+link+is+invalid+or+has+expired",
      {
        headers: {
          host: "0.0.0.0:8080",
          "x-forwarded-proto": "https",
        },
      }
    );

    const callbackRes = await authCallbackGet(callbackReq);
    expect(callbackRes.status).toBe(307);
    expect(callbackRes.headers.get("location")).toBe(
      "https://chinnuverse-production.up.railway.app/auth/sign-in?error=Email+link+is+invalid+or+has+expired"
    );

    const adminReq = new NextRequest("https://0.0.0.0:8080/admin", {
      headers: {
        host: "0.0.0.0:8080",
        "x-forwarded-proto": "https",
      },
    });

    const adminRes = await updateSupabaseSession(adminReq);
    expect(adminRes.status).toBe(307);
    expect(adminRes.headers.get("location")).toBe(
      "https://chinnuverse-production.up.railway.app/auth/sign-in?next=%2Fadmin"
    );
  });
});
