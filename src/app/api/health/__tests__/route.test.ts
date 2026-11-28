import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { GET } from "../route";

describe("GET /api/health", () => {
  it("returns ok health status without leaking secrets", async () => {
    const req = new NextRequest("http://localhost:3000/api/health");
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.status).toBe("ok");
    expect(body.service).toBe("chinnuverse");
    expect(typeof body.checks.primaryProviderConfigured).toBe("boolean");
    expect(typeof body.checks.fallbackProviderConfigured).toBe("boolean");
    expect(typeof body.checks.supabaseConfigured).toBe("boolean");
  });
});
