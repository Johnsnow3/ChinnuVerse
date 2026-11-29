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

  it("renders API Provider Management cards and allows confirmed priority promotion & health checks", async () => {
    const initialPayload = {
      primaryProvider: "jsmoviebox",
      secondaryProvider: "moviebox",
      updatedAt: "2026-11-29T04:00:00.000Z",
      updatedBy: "admin-1",
      updatedByEmail: "admin@chinnuverse.test",
      source: "database",
      endpoints: {
        primaryHost: "https://jsmovieboxapi.vercel.app",
        fallbackHost: "https://movieboxapi.vercel.app",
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
        {
          id: "moviebox",
          name: "MovieBox API",
          baseUrl: "https://movieboxapi.vercel.app",
          role: "Secondary",
          isPrimary: false,
          health: {
            provider: "moviebox",
            healthStatus: "Degraded",
            lastCheckedAt: "2026-11-29T04:00:00.000Z",
            lastSuccessfulAt: "2026-11-29T03:50:00.000Z",
            latencyMs: 2800,
            statusCode: 200,
            consecutiveFailures: 1,
            lastError: null,
          },
          circuit: {
            provider: "moviebox",
            state: "closed",
            consecutiveFailures: 0,
            cooldownRemainingMs: 0,
          },
        },
      ],
      diagnostics: {
        cache: { size: 12 },
        circuits: {
          moviebox: { state: "closed", consecutiveFailures: 0, cooldownRemainingMs: 0 },
          jsmoviebox: { state: "closed", consecutiveFailures: 0, cooldownRemainingMs: 0 },
        },
      },
      probeResult: null,
      recentEvents: [],
    };

    const swappedPayload = {
      ...initialPayload,
      primaryProvider: "moviebox",
      secondaryProvider: "jsmoviebox",
      providers: [
        { ...initialPayload.providers[1]!, role: "Primary", isPrimary: true },
        { ...initialPayload.providers[0]!, role: "Secondary", isPrimary: false },
      ],
    };

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify(initialPayload), { status: 200 })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(swappedPayload), { status: 200 })
      );

    render(
      <ToastProvider>
        <AdminProvidersPage />
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("API Provider Management")).toBeTruthy();
      expect(screen.getByText("JSMovieBox API")).toBeTruthy();
      expect(screen.getByText("MovieBox API")).toBeTruthy();
      expect(screen.getByText("https://jsmovieboxapi.vercel.app")).toBeTruthy();
      expect(screen.getByText("https://movieboxapi.vercel.app")).toBeTruthy();
      expect(screen.getByText("Online")).toBeTruthy();
      expect(screen.getByText("Degraded")).toBeTruthy();
      expect(screen.getByText(/Clear Cache \(12\)/i)).toBeTruthy();
    });

    // Click "Set as Primary" on the Secondary provider card
    fireEvent.click(screen.getByRole("button", { name: "Set as Primary" }));

    await waitFor(() => {
      expect(
        screen.getByText("Confirm Provider Priority Change")
      ).toBeTruthy();
    });

    fireEvent.click(
      screen.getByRole("button", { name: "Confirm Priority Change" })
    );

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        "/api/admin/provider-settings",
        expect.objectContaining({ method: "PUT" })
      );
      expect(screen.getByText(/Primary: MovieBox API/i)).toBeTruthy();
    });
  });

  it("keeps previous priority intact and offers Retry Save when saving fails", async () => {
    const initialPayload = {
      primaryProvider: "jsmoviebox",
      secondaryProvider: "moviebox",
      updatedAt: null,
      updatedBy: null,
      updatedByEmail: null,
      source: "default",
      endpoints: {
        primaryHost: "https://jsmovieboxapi.vercel.app",
        fallbackHost: "https://movieboxapi.vercel.app",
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
            latencyMs: 110,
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
        {
          id: "moviebox",
          name: "MovieBox API",
          baseUrl: "https://movieboxapi.vercel.app",
          role: "Secondary",
          isPrimary: false,
          health: {
            provider: "moviebox",
            healthStatus: "Online",
            lastCheckedAt: "2026-11-29T04:00:00.000Z",
            lastSuccessfulAt: "2026-11-29T04:00:00.000Z",
            latencyMs: 140,
            statusCode: 200,
            consecutiveFailures: 0,
            lastError: null,
          },
          circuit: {
            provider: "moviebox",
            state: "closed",
            consecutiveFailures: 0,
            cooldownRemainingMs: 0,
          },
        },
      ],
      diagnostics: {
        cache: { size: 0 },
        circuits: {
          moviebox: { state: "closed", consecutiveFailures: 0, cooldownRemainingMs: 0 },
          jsmoviebox: { state: "closed", consecutiveFailures: 0, cooldownRemainingMs: 0 },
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
        new Response(JSON.stringify({ error: "Database offline" }), {
          status: 500,
        })
      );

    render(
      <ToastProvider>
        <AdminProvidersPage />
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/Primary: JSMovieBox API/i)).toBeTruthy();
    });

    fireEvent.click(
      screen.getByRole("button", { name: /Swap Provider Priority/i })
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Confirm Priority Change" })
    );

    await waitFor(() => {
      expect(
        screen.getByText("Priority update could not be saved")
      ).toBeTruthy();
      expect(
        screen.getByRole("button", { name: /Retry Save/i })
      ).toBeTruthy();
      // Previous active priority stays intact
      expect(screen.getByText(/Primary: JSMovieBox API/i)).toBeTruthy();
    });
  });
});
