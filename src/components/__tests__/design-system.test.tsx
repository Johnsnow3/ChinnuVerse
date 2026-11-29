// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ToastProvider, useToast } from "@/components/ui/ToastProvider";
import { GuestLibraryProvider } from "@/components/providers/GuestLibraryProvider";
import { PosterCard } from "@/components/cinema/PosterCard";
import { TelegramJoinModal } from "@/components/layout/TelegramJoinModal";
import { CommandSearchModal } from "@/components/layout/CommandSearchModal";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { ChinnuVerseLogo } from "@/components/brand/ChinnuVerseLogo";
import type { MovieCard } from "@/types/media";

const pushMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

const SAMPLE_MOVIE: MovieCard = {
  id: "moviebox:6391474290696802080",
  provider: "moviebox",
  providerId: "6391474290696802080",
  subjectId: "6391474290696802080",
  detailPath: "inception-e1BOR6f19C7",
  title: "Inception",
  posterUrl: "https://pbcdnw.aoneroom.com/image/test.jpg",
  year: 2010,
  rating: 8.8,
  genres: ["Action", "Sci-Fi"],
  mediaType: "movie",
  hasResource: true,
};

const SAMPLE_SERIES: MovieCard = {
  ...SAMPLE_MOVIE,
  id: "moviebox:6207982430134357800",
  providerId: "6207982430134357800",
  subjectId: "6207982430134357800",
  title: "Breaking Bad",
  mediaType: "series",
};

describe("M2 Design System & Brand Shell", () => {
  beforeEach(() => {
    localStorage.clear();
    pushMock.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it("toggles PosterCard watchlist state with localStorage persistence and routes series cleanly", () => {
    render(
      <ToastProvider>
        <GuestLibraryProvider>
          <PosterCard item={SAMPLE_MOVIE} />
          <PosterCard item={SAMPLE_SERIES} />
        </GuestLibraryProvider>
      </ToastProvider>
    );

    const movieLink = screen.getByLabelText("View Inception");
    expect(movieLink.getAttribute("href")).toBe(
      "/movie/moviebox/6391474290696802080"
    );

    const seriesLink = screen.getByLabelText("View Breaking Bad");
    expect(seriesLink.getAttribute("href")).toBe(
      "/series/moviebox/6207982430134357800"
    );

    const bookmarkBtn = screen.getByLabelText("Add Inception to watchlist");
    expect(bookmarkBtn.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(bookmarkBtn);
    expect(
      screen
        .getByLabelText("Remove Inception from watchlist")
        .getAttribute("aria-pressed")
    ).toBe("true");
    expect(localStorage.getItem("chinnuverse_watchlist_v1")).toContain(
      "Inception"
    );
  });

  it("renders PosterCard fallback when image fails to load", () => {
    render(
      <ToastProvider>
        <GuestLibraryProvider>
          <PosterCard item={SAMPLE_MOVIE} />
        </GuestLibraryProvider>
      </ToastProvider>
    );

    const img = screen.getByAltText("Inception poster");
    fireEvent.error(img);
    expect(screen.queryByAltText("Inception poster")).toBeNull();
  });

  it("opens TelegramJoinModal on first visit and persists dismissal", () => {
    render(<TelegramJoinModal />);
    expect(
      screen.getByText("Join MovieBeastXZone on Telegram")
    ).toBeTruthy();

    const channelLink = screen.getByRole("link", {
      name: /Join Channel \(@MovieBeastXZone\)/i,
    });
    expect(channelLink.getAttribute("href")).toBe("https://t.me/MovieBeastXZone");

    fireEvent.click(screen.getByLabelText("Close Telegram banner"));
    expect(screen.queryByText("Join MovieBeastXZone on Telegram")).toBeNull();
    expect(
      localStorage.getItem("chinnuverse_telegram_banner_dismissed_v1")
    ).toBe("1");
  });

  it("supports CommandSearchModal keyboard submit and Escape close", () => {
    const onClose = vi.fn();
    render(
      <ToastProvider>
        <GuestLibraryProvider>
          <CommandSearchModal open onClose={onClose} />
        </GuestLibraryProvider>
      </ToastProvider>
    );

    const input = screen.getByLabelText("Search movies and TV series");
    fireEvent.change(input, { target: { value: "Interstellar" } });
    fireEvent.submit(input.closest("form")!);

    expect(pushMock).toHaveBeenCalledWith("/search?q=Interstellar");
    expect(localStorage.getItem("chinnuverse_recent_searches_v1")).toContain(
      "Interstellar"
    );

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });

  it("toggles mobile navigation drawer from SiteHeader", () => {
    render(
      <ToastProvider>
        <GuestLibraryProvider>
          <SiteHeader />
        </GuestLibraryProvider>
      </ToastProvider>
    );

    const menuButton = screen.getByLabelText("Open menu");
    fireEvent.click(menuButton);
    expect(screen.getByLabelText("Mobile navigation")).toBeTruthy();

    fireEvent.click(screen.getByLabelText("Close navigation drawer"));
    expect(screen.queryByLabelText("Mobile navigation")).toBeNull();
  });

  it("displays and dismisses Toast notifications", () => {
    function Trigger() {
      const { toast } = useToast();
      return (
        <button
          type="button"
          onClick={() => toast({ title: "Saved item", tone: "success", durationMs: 0 })}
        >
          Fire Toast
        </button>
      );
    }

    render(
      <ToastProvider>
        <Trigger />
      </ToastProvider>
    );

    fireEvent.click(screen.getByText("Fire Toast"));
    expect(screen.getByText("Saved item")).toBeTruthy();

    fireEvent.click(screen.getByLabelText("Dismiss notification"));
    expect(screen.queryByText("Saved item")).toBeNull();
  });

  it("omits provider adapter credit in SiteFooter and tightens ChinnuVerseLogo wordmark spacing", () => {
    const { container } = render(
      <>
        <ChinnuVerseLogo variant="navbar" size="sm" />
        <SiteFooter />
      </>
    );

    expect(screen.queryByText(/Powered by MovieBox/i)).toBeNull();
    const navSvg = container.querySelector("svg");
    expect(navSvg?.getAttribute("viewBox")).toBe("11 11 38 43");
    expect(container.querySelector(".gap-0")).toBeTruthy();
  });
});
