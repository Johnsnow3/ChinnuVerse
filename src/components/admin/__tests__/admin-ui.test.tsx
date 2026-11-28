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

  it("displays sanitized provider diagnostics and cache action on AdminProvidersPage", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          endpoints: {
            primaryHost: "https://movieboxapi.vercel.app",
            fallbackHost: "https://jsmovieboxapi.vercel.app",
          },
          diagnostics: {
            cache: { size: 12 },
            circuits: {
              moviebox: { state: "CLOSED", consecutiveFailures: 0 },
              jsmoviebox: { state: "CLOSED", consecutiveFailures: 0 },
            },
          },
          probeResult: {
            moviebox: { healthy: true, latencyMs: 112, statusCode: 200 },
            jsmoviebox: { healthy: true, latencyMs: 145, statusCode: 200 },
          },
          recentEvents: [],
        }),
        { status: 200 }
      )
    );

    render(
      <ToastProvider>
        <AdminProvidersPage />
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Providers & Cache Health")).toBeTruthy();
      expect(screen.getByText("Primary Provider (MovieBox)")).toBeTruthy();
      expect(screen.getByText(/Clear Cache \(12\)/i)).toBeTruthy();
    });
  });
});
