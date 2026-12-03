// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { GuestLibraryProvider } from "@/components/providers/GuestLibraryProvider";
import SignInPage from "@/app/auth/sign-in/page";
import SignUpPage from "@/app/auth/sign-up/page";
import WatchlistPage from "@/app/watchlist/page";
import ProfilePage from "@/app/profile/page";
import DownloadsPage from "@/app/downloads/page";

let mockSearchParams = new URLSearchParams();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/watchlist",
  useSearchParams: () => mockSearchParams,
}));

describe("M8 Auth & Library Pages", () => {
  beforeEach(() => {
    localStorage.clear();
    mockSearchParams = new URLSearchParams();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders Sign In page and handles email/password fields cleanly", () => {
    render(
      <ToastProvider>
        <GuestLibraryProvider>
          <SignInPage />
        </GuestLibraryProvider>
      </ToastProvider>
    );

    expect(screen.getByText("Welcome Back")).toBeTruthy();
    expect(screen.getByLabelText("Email address")).toBeTruthy();
    expect(screen.getByLabelText("Password")).toBeTruthy();
  });

  it("shows resend verification option on expired verification link errors", () => {
    mockSearchParams = new URLSearchParams(
      "error=Email%20link%20is%20invalid%20or%20has%20expired"
    );

    render(
      <ToastProvider>
        <GuestLibraryProvider>
          <SignInPage />
        </GuestLibraryProvider>
      </ToastProvider>
    );

    expect(screen.getByRole("alert").textContent).toContain(
      "already been used"
    );
    expect(
      screen.getByRole("button", { name: "Resend Verification Email" })
    ).toBeTruthy();
  });

  it("validates minimum 8-char password in Sign Up page", async () => {
    render(
      <ToastProvider>
        <GuestLibraryProvider>
          <SignUpPage />
        </GuestLibraryProvider>
      </ToastProvider>
    );

    fireEvent.change(screen.getByLabelText("Display name"), {
      target: { value: "John Snow" },
    });
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "john@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password (minimum 8 characters)"), {
      target: { value: "short" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create Account" }));

    expect(screen.getByRole("alert").textContent).toContain("8 characters");
  });

  it("renders guest watchlist and profile pages cleanly without blocking guest access", () => {
    localStorage.setItem(
      "chinnuverse_watchlist_v1",
      JSON.stringify([
        {
          id: "moviebox:5390197429792821032",
          provider: "moviebox",
          providerId: "5390197429792821032",
          subjectId: "5390197429792821032",
          detailPath: "titanic-m7a9yt0abq6",
          title: "Titanic",
          year: 1997,
          genres: ["Drama"],
          mediaType: "movie",
        },
      ])
    );

    const { unmount } = render(
      <ToastProvider>
        <GuestLibraryProvider>
          <WatchlistPage />
        </GuestLibraryProvider>
      </ToastProvider>
    );

    expect(screen.getByText("Your Watchlist")).toBeTruthy();
    expect(screen.getAllByText("Titanic").length).toBeGreaterThan(0);
    expect(screen.getByText("Guest Local Mode")).toBeTruthy();
    unmount();

    const { unmount: unmountProfile } = render(
      <ToastProvider>
        <GuestLibraryProvider>
          <ProfilePage />
        </GuestLibraryProvider>
      </ToastProvider>
    );
    expect(screen.getByText("Guest Visitor")).toBeTruthy();
    expect(screen.getByText("Watchlist")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Sign In" })).toBeTruthy();
    expect(screen.queryByText(/Cloud Sync Active/i)).toBeNull();
    expect(screen.queryByText(/Sync Ready/i)).toBeNull();
    expect(screen.queryByText(/Last sync summary/i)).toBeNull();
    unmountProfile();

    localStorage.setItem(
      "chinnuverse_download_history_v1",
      JSON.stringify([
        {
          id: "dl-1",
          provider: "jsmoviebox",
          subjectId: "999",
          detailPath: "inception-999",
          mediaType: "movie",
          titleSnapshot: "Inception",
          qualityLabel: "1080p",
          format: "mp4",
          sizeBytes: 104857600,
          fileName: "Inception-1080p.mp4",
          status: "completed",
          startedAt: "2026-12-03T10:00:00Z",
          completedAt: "2026-12-03T10:01:00Z",
        },
      ])
    );

    render(
      <ToastProvider>
        <GuestLibraryProvider>
          <DownloadsPage />
        </GuestLibraryProvider>
      </ToastProvider>
    );
    expect(screen.getByText("Download History")).toBeTruthy();
    expect(screen.getByText("Inception")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Open Title/i })).toBeTruthy();
    expect(
      screen.getByRole("link", { name: /Sign In to Sync Across Devices/i })
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: /Clear History/i })).toBeTruthy();
    expect(screen.queryByText(/Cloud Synced/i)).toBeNull();
    expect(screen.queryByText(/Guest Local Mode/i)).toBeNull();
    expect(
      screen.queryByText(/Authorized download requests initiated/i)
    ).toBeNull();
    expect(
      screen.queryByText(/downloaded directly from source media/i)
    ).toBeNull();
  });
});
