// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { GuestLibraryProvider } from "@/components/providers/GuestLibraryProvider";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { MobileBottomNav } from "@/components/layout/MobileBottomNav";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { HeroSpotlight } from "@/components/home/HeroSpotlight";
import { PosterCard } from "@/components/cinema/PosterCard";
import type { MovieCard } from "@/types/media";

const pushMock = vi.fn();
let mockPathname = "/";
let mockSearchParams = new URLSearchParams();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
  usePathname: () => mockPathname,
  useSearchParams: () => mockSearchParams,
}));

function TestProviders({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <GuestLibraryProvider>{children}</GuestLibraryProvider>
    </ToastProvider>
  );
}

const sampleSlides: Array<MovieCard & { trailerUrl?: string }> = [
  {
    id: "jsmoviebox:101",
    provider: "jsmoviebox",
    providerId: "101",
    subjectId: "101",
    title: "Percy Jackson and the Olympians",
    mediaType: "series",
    posterUrl: "https://example.com/percy.jpg",
    backdropUrl: "https://example.com/percy-bg.jpg",
    year: 2023,
    rating: 7.0,
    genres: ["Action", "Adventure", "Family"],
    overview: "A demigod embarks on a quest.",
    detailPath: "percy-jackson",
    hasResource: true,
    durationSeconds: 2700,
  },
  {
    id: "jsmoviebox:202",
    provider: "jsmoviebox",
    providerId: "202",
    subjectId: "202",
    title: "Wednesday",
    mediaType: "series",
    posterUrl: "https://example.com/wednesday.jpg",
    backdropUrl: "https://example.com/wednesday-bg.jpg",
    year: 2022,
    rating: 8.5,
    genres: ["Mystery", "Comedy"],
    overview: "Wednesday Addams investigates Nevermore.",
    detailPath: "wednesday",
    hasResource: true,
    durationSeconds: 3000,
    trailerUrl: "https://example.com/trailers/wednesday",
  },
];

describe("ChinnuVerse Responsive Redesign Shell & Components", () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.body.style.overflow = "";
    mockPathname = "/";
    mockSearchParams = new URLSearchParams();
    pushMock.mockReset();

    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  });

  afterEach(() => {
    cleanup();
    document.body.style.overflow = "";
  });

  describe("MobileBottomNav", () => {
    it("renders all 6 destinations and marks Home active on /", () => {
      render(
        <TestProviders>
          <MobileBottomNav />
        </TestProviders>
      );

      const nav = screen.getByRole("navigation", {
        name: "Mobile bottom navigation",
      });
      expect(nav).toBeTruthy();

      const expectedLinks = [
        { name: "Home", href: "/" },
        { name: "Search", href: "/search" },
        { name: "OTT", href: "/providers" },
        { name: "Live TV", href: "/live-tv" },
        { name: "Downloads", href: "/downloads" },
        { name: "Profile", href: "/profile" },
      ];

      for (const item of expectedLinks) {
        const link = screen.getByRole("link", { name: item.name });
        expect(link.getAttribute("href")).toBe(item.href);
      }

      expect(
        screen.getByRole("link", { name: "Home" }).getAttribute("aria-current")
      ).toBe("page");
      expect(
        screen.getByRole("link", { name: "Search" }).getAttribute("aria-current")
      ).toBeNull();
      expect(screen.queryByRole("link", { name: "Sports" })).toBeNull();
    });

    it("highlights OTT on /providers and nested provider routes", () => {
      mockPathname = "/providers";

      render(
        <TestProviders>
          <MobileBottomNav />
        </TestProviders>
      );

      expect(
        screen.getByRole("link", { name: "OTT" }).getAttribute("aria-current")
      ).toBe("page");
      expect(
        screen.getByRole("link", { name: "Live TV" }).getAttribute("aria-current")
      ).toBeNull();
    });

    it("highlights Live TV on /live-tv including category views", () => {
      mockPathname = "/live-tv";
      mockSearchParams = new URLSearchParams("category=Live+Sports");

      render(
        <TestProviders>
          <MobileBottomNav />
        </TestProviders>
      );

      expect(
        screen.getByRole("link", { name: "Live TV" }).getAttribute("aria-current")
      ).toBe("page");
      expect(
        screen.getByRole("link", { name: "OTT" }).getAttribute("aria-current")
      ).toBeNull();
    });

    it("hides completely on dedicated /watch routes so player controls remain clear", () => {
      mockPathname = "/watch/jsmoviebox/101";

      render(
        <TestProviders>
          <MobileBottomNav />
        </TestProviders>
      );

      expect(
        screen.queryByRole("navigation", { name: "Mobile bottom navigation" })
      ).toBeNull();
    });
  });

  describe("SiteHeader & Left Slide-out Drawer", () => {
    it("opens left drawer, locks body scroll, wraps focus, closes via backdrop/Escape, and restores trigger focus", async () => {
      render(
        <TestProviders>
          <SiteHeader />
        </TestProviders>
      );

      const trigger = screen.getByRole("button", { name: "Open menu" });
      trigger.focus();
      expect(document.activeElement).toBe(trigger);

      fireEvent.click(trigger);

      const dialog = screen.getByRole("dialog", { name: "Mobile navigation" });
      expect(dialog.className).toContain("justify-start");
      expect(document.body.style.overflow).toBe("hidden");

      const drawerOttLinks = Array.from(dialog.querySelectorAll("a")).filter(
        (a) => a.textContent?.trim() === "OTT"
      );
      expect(drawerOttLinks).toHaveLength(1);
      expect(drawerOttLinks[0]?.getAttribute("href")).toBe("/providers");
      expect(screen.queryByText(/Streaming Partners/i)).toBeNull();

      const headerOttLinks = screen
        .getAllByRole("link", { name: /^OTT$/i })
        .filter((el) => el.getAttribute("href") === "/providers");
      expect(headerOttLinks.length).toBeGreaterThanOrEqual(1);
      expect(screen.queryByRole("link", { name: /^Streaming$/i })).toBeNull();

      const closeBtn = screen.getByRole("button", {
        name: "Close navigation drawer",
      });
      await waitFor(() => {
        expect(document.activeElement).toBe(closeBtn);
      });

      // Escape closes and restores focus & body scroll
      fireEvent.keyDown(document, { key: "Escape" });
      expect(
        screen.queryByRole("dialog", { name: "Mobile navigation" })
      ).toBeNull();
      expect(document.body.style.overflow).toBe("");
      expect(document.activeElement).toBe(trigger);

      // Re-open and test backdrop click close
      fireEvent.click(trigger);
      const reopened = screen.getByRole("dialog", {
        name: "Mobile navigation",
      });
      fireEvent.click(reopened);
      expect(
        screen.queryByRole("dialog", { name: "Mobile navigation" })
      ).toBeNull();
      expect(document.body.style.overflow).toBe("");
    });

    it("submits global inline search input to /search?q=...", () => {
      render(
        <TestProviders>
          <SiteHeader />
        </TestProviders>
      );

      const input = screen.getByLabelText("Search movies, series, and channels");
      fireEvent.change(input, { target: { value: "RRR Telugu" } });
      fireEvent.submit(input.closest("form")!);

      expect(pushMock).toHaveBeenCalledWith("/search?q=RRR%20Telugu");
    });
  });

  describe("HeroSpotlight", () => {
    it("shows Explore Details when trailerUrl is absent and Trailer modal only when valid trailerUrl exists", () => {
      render(
        <TestProviders>
          <HeroSpotlight items={sampleSlides} />
        </TestProviders>
      );

      expect(
        screen.getByRole("heading", { name: "Percy Jackson and the Olympians" })
      ).toBeTruthy();
      expect(
        screen.getByRole("link", { name: "Explore Details" })
      ).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Trailer" })).toBeNull();

      // Switch to slide 2 which has a verified https trailerUrl
      fireEvent.click(screen.getByRole("button", { name: "Next featured title" }));
      expect(screen.getByRole("heading", { name: "Wednesday" })).toBeTruthy();
      expect(screen.queryByRole("link", { name: "Explore Details" })).toBeNull();

      const trailerBtn = screen.getByRole("button", { name: "Trailer" });
      fireEvent.click(trailerBtn);
      expect(
        screen.getByRole("dialog", { name: "Wednesday trailer" })
      ).toBeTruthy();

      fireEvent.keyDown(window, { key: "Escape" });
      expect(
        screen.queryByRole("dialog", { name: "Wednesday trailer" })
      ).toBeNull();
    });

    it("supports touch swipe left/right across hero slides", () => {
      render(
        <TestProviders>
          <HeroSpotlight items={sampleSlides} />
        </TestProviders>
      );

      const section = screen.getByRole("region", { name: "Featured spotlight" });
      fireEvent.touchStart(section, {
        touches: [{ clientX: 300 }],
      });
      fireEvent.touchEnd(section, {
        changedTouches: [{ clientX: 160 }],
      });

      expect(screen.getByRole("heading", { name: "Wednesday" })).toBeTruthy();
    });
  });

  describe("PosterCard", () => {
    it("displays top-left Year or Rank badge, top-right gold rating, and toggles watchlist bookmark", () => {
      const wednesdayCard = sampleSlides[1]!;
      const { rerender } = render(
        <TestProviders>
          <PosterCard item={wednesdayCard} />
        </TestProviders>
      );

      expect(screen.getByText("2022")).toBeTruthy();
      expect(screen.getByText("8.5")).toBeTruthy();

      const toggleBtn = screen.getByRole("button", {
        name: "Add Wednesday to watchlist",
      });
      expect(toggleBtn.getAttribute("aria-pressed")).toBe("false");
      fireEvent.click(toggleBtn);
      expect(
        screen.getByRole("button", {
          name: "Remove Wednesday from watchlist",
        }).getAttribute("aria-pressed")
      ).toBe("true");

      rerender(
        <TestProviders>
          <PosterCard item={wednesdayCard} rank={2} />
        </TestProviders>
      );
      expect(screen.getByText("#2")).toBeTruthy();
    });
  });
});
