// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { AdminShell } from "@/components/admin/AdminShell";
import AdminUsersPage from "@/app/admin/users/page";
import AdminProvidersPage from "@/app/admin/providers/page";

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/users",
}));

describe("M9 Admin UI Shell, Confirmation Dialog & Diagnostics", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders AdminShell navigation links cleanly", () => {
    render(
      <AdminShell
        profile={{
          id: "admin-1",
          email: "admin@example.com",
          displayName: "Admin Chief",
          avatarUrl: null,
          emailConfirmed: true,
          role: "admin",
        }}
      >
        <div>Admin Workspace Content</div>
      </AdminShell>
    );

    expect(screen.getByText("Admin Console")).toBeTruthy();
    expect(screen.getByText("Users & Roles")).toBeTruthy();
    expect(screen.getByText("Collections")).toBeTruthy();
    expect(screen.getByText("Site Settings")).toBeTruthy();
    expect(screen.getByText("Providers")).toBeTruthy();
    expect(screen.getByText("Audit Log")).toBeTruthy();
    expect(screen.getByText("Admin Workspace Content")).toBeTruthy();
  });

  it("requires confirmation modal before mutating user role on AdminUsersPage", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            currentAdminId: "admin-1",
            schemaPending: false,
            users: [
              {
                id: "admin-1",
                email: "admin@example.com",
                displayName: "Admin Chief",
                role: "admin",
                emailConfirmed: true,
                bannedUntil: null,
                lastSignInAt: null,
                createdAt: "2026-11-28T00:00:00Z",
              },
              {
                id: "user-2",
                email: "member@example.com",
                displayName: "Cine Member",
                role: "user",
                emailConfirmed: true,
                bannedUntil: null,
                lastSignInAt: null,
                createdAt: "2026-11-28T00:00:00Z",
              },
            ],
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ currentAdminId: "admin-1", users: [] }),
          { status: 200 }
        )
      );

    render(
      <ToastProvider>
        <AdminUsersPage />
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Cine Member")).toBeTruthy();
    });

    // Self demote/suspend buttons should be disabled
    const demoteBtn = screen.getByRole("button", { name: /Demote to Member/i });
    expect((demoteBtn as HTMLButtonElement).disabled).toBe(true);

    // Promote Member opens confirmation dialog first
    fireEvent.click(screen.getByRole("button", { name: /Promote to Admin/i }));
    expect(screen.getByText("Confirm Privileged Action")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Confirm & Audit/i }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/admin/users",
        expect.objectContaining({ method: "PATCH" })
      );
    });
  });

  it("renders single-provider JSMovieBox API card, verified endpoint, health check, and cache clear without MovieBox controls", async () => {
    const initialPayload = {
      primaryProvider: "jsmoviebox",
      secondaryProvider: null,
      singleProviderMode: true,
      updatedAt: "2026-11-29T04:00:00.000Z",
      updatedBy: "admin-1",
      updatedByEmail: "admin@chinnuverse.test",
      source: "enforced",
      endpoints: {
        primaryHost: "https://jsmovieboxapi.vercel.app",
      },
      providers: [
        {
          id: "jsmoviebox",
          name: "JSMovieBox API",
          baseUrl: "https://jsmovieboxapi.vercel.app",
          role: "Primary",
          isPrimary: true,
          health: {
            provider: "jsmoviebox",
            healthStatus: "Online",
            lastCheckedAt: "2026-11-29T04:00:00.000Z",
            lastSuccessfulAt: "2026-11-29T04:00:00.000Z",
            latencyMs: 145,
            statusCode: 200,
            consecutiveFailures: 0,
            lastError: null,
          },
          circuit: {
            provider: "jsmoviebox",
            state: "closed",
            consecutiveFailures: 0,
            cooldownRemainingMs: 0,
          },
        },
      ],
      diagnostics: {
        cache: { size: 12 },
        circuits: {
          jsmoviebox: { state: "closed", consecutiveFailures: 0, cooldownRemainingMs: 0 },
        },
      },
      probeResult: null,
      recentEvents: [],
    };

    const probePayload = {
      ...initialPayload,
      probe: { healthy: true, latencyMs: 112 },
    };

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify(initialPayload), { status: 200 })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(probePayload), { status: 200 })
      );

    render(
      <ToastProvider>
        <AdminProvidersPage />
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("API Provider Management")).toBeTruthy();
      expect(screen.getByText("JSMovieBox API")).toBeTruthy();
      expect(screen.getAllByText("https://jsmovieboxapi.vercel.app").length).toBeGreaterThan(0);
      expect(screen.getByText("Sole Primary")).toBeTruthy();
      expect(screen.getByText("Online")).toBeTruthy();
      expect(screen.getByText(/Clear Cache \(12\)/i)).toBeTruthy();
    });

    // MovieBox & swap controls must NOT be present
    expect(screen.queryByText("MovieBox API")).toBeNull();
    expect(screen.queryByRole("button", { name: /Swap Provider Priority/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Set as Primary/i })).toBeNull();

    fireEvent.click(screen.getAllByRole("button", { name: "Check Health" })[1]!);

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        "/api/admin/providers/jsmoviebox/health",
        expect.objectContaining({ method: "POST" })
      );
    });
  });

  it("handles provider probe HTTP errors gracefully while displaying single-provider status", async () => {
    const initialPayload = {
      primaryProvider: "jsmoviebox",
      secondaryProvider: null,
      singleProviderMode: true,
      updatedAt: null,
      updatedBy: null,
      updatedByEmail: null,
      source: "enforced",
      endpoints: {
        primaryHost: "https://jsmovieboxapi.vercel.app",
      },
      providers: [
        {
          id: "jsmoviebox",
          name: "JSMovieBox API",
          baseUrl: "https://jsmovieboxapi.vercel.app",
          role: "Primary",
          isPrimary: true,
          health: {
            provider: "jsmoviebox",
            healthStatus: "Degraded",
            lastCheckedAt: "2026-11-29T04:00:00.000Z",
            lastSuccessfulAt: "2026-11-29T03:50:00.000Z",
            latencyMs: 3100,
            statusCode: 503,
            consecutiveFailures: 1,
            lastError: "Upstream 503",
          },
          circuit: {
            provider: "jsmoviebox",
            state: "closed",
            consecutiveFailures: 1,
            cooldownRemainingMs: 0,
          },
        },
      ],
      diagnostics: {
        cache: { size: 0 },
        circuits: {
          jsmoviebox: { state: "closed", consecutiveFailures: 1, cooldownRemainingMs: 0 },
        },
      },
      probeResult: null,
      recentEvents: [],
    };

    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify(initialPayload), { status: 200 })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "Probe timed out" }), {
          status: 500,
        })
      );

    render(
      <ToastProvider>
        <AdminProvidersPage />
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/Sole Primary: JSMovieBox API/i)).toBeTruthy();
      expect(screen.getByText(/Upstream 503/i)).toBeTruthy();
    });

    fireEvent.click(screen.getAllByRole("button", { name: "Check Health" })[1]!);

    await waitFor(() => {
      expect(screen.getByText("Probe timed out")).toBeTruthy();
      expect(screen.getByText(/Sole Primary: JSMovieBox API/i)).toBeTruthy();
    });
  });
});
