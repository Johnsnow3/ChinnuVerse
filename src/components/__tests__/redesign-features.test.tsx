// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { GuestLibraryProvider } from "@/components/providers/GuestLibraryProvider";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { CastAndCrewStrip } from "@/components/detail/CastAndCrewStrip";
import { TitleDetailHero } from "@/components/detail/TitleDetailHero";
import { MovieMediaAvailability } from "@/components/detail/MovieMediaAvailability";
import { ShareRow } from "@/components/detail/ShareRow";
import type { CastMember, MediaResolutionBundle, TitleDetails } from "@/types/media";

const pushMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, refresh: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

const TEST_TITLE: TitleDetails = {
  id: "jsmoviebox:901",
  provider: "jsmoviebox",
  providerId: "901",
  subjectId: "901",
  detailPath: "avengers-endgame",
  title: "Avengers: Endgame",
  posterUrl: "https://example.com/endgame.jpg",
  year: 2019,
  rating: 8.4,
  durationSeconds: 10860,
  genres: ["Action", "Adventure"],
  mediaType: "movie",
  overview: "Remaining heroes assemble to undo the snap.",
  hasResource: true,
  cast: [],
  seasons: [],
  keywords: [],
};

const SAMPLE_BUNDLE: MediaResolutionBundle = {
  provider: "jsmoviebox",
  subjectId: "901",
  detailPath: "avengers-endgame",
  season: 0,
  episode: 0,
  hasResource: true,
  limited: false,
  streams: [
    {
      id: "s-480",
      label: "480p",
      quality: 480,
      format: "MP4",
      codec: "h264",
      sizeBytes: 347_000_000,
      url: "https://proxy.example/stream-480",
      isAvailable: true,
    },
    {
      id: "s-720",
      label: "720p",
      quality: 720,
      format: "MP4",
      codec: "h264",
      sizeBytes: 1_510_000_000,
      url: "https://proxy.example/stream-720",
      isAvailable: true,
    },
  ],
  downloads: [],
  captions: [],
};

const CAST_LIST: CastMember[] = [
  { staffId: "1", name: "Robert Downey Jr.", role: "Tony Stark", staffType: 1 },
  { staffId: "2", name: "Chris Evans", role: "Steve Rogers", staffType: 1 },
  { staffId: "3", name: "Scarlett Johansson", role: "Natasha Romanoff", staffType: 1 },
  { staffId: "4", name: "Mark Ruffalo", role: "Bruce Banner", staffType: 1 },
  { staffId: "5", name: "Anthony Russo", role: "Director", staffType: 2 },
  { staffId: "6", name: "Joe Russo", role: "Director", staffType: 2 },
];

describe("Redesign Features: Search Dropdown, Detail Page, Share & Cast Marquee", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    localStorage.clear();
    pushMock.mockReset();
  });

  afterEach(() => {
    cleanup();
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("debounces live global search dropdown, navigates via keyboard, supports retry & See all", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        json: async () => ({ items: [] }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          items: [
            {
              word: "Avengers: Endgame",
              subject: {
                id: "jsmoviebox:901",
                provider: "jsmoviebox",
                providerId: "901",
                subjectId: "901",
                title: "Avengers: Endgame",
                year: 2019,
                genres: ["Action"],
                mediaType: "movie",
                hasResource: true,
              },
            },
            {
              word: "Avengers: Infinity War",
              subject: {
                id: "jsmoviebox:902",
                provider: "jsmoviebox",
                providerId: "902",
                subjectId: "902",
                title: "Avengers: Infinity War",
                year: 2018,
                genres: ["Action"],
                mediaType: "movie",
                hasResource: true,
              },
            },
          ],
        }),
      } as Response);

    global.fetch = fetchMock;

    render(
      <ToastProvider>
        <GuestLibraryProvider>
          <SiteHeader />
        </GuestLibraryProvider>
      </ToastProvider>
    );

    const input = screen.getByLabelText("Search movies, series, and channels");
    // Short 1-char query does NOT fetch
    fireEvent.change(input, { target: { value: "A" } });
    await new Promise((r) => setTimeout(r, 320));
    expect(fetchMock).not.toHaveBeenCalled();

    // Multi-char query triggers rich suggestions (initially errors -> shows Retry)
    fireEvent.change(input, { target: { value: "Avengers" } });
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => {
      expect(screen.getByText("Avengers: Endgame")).toBeTruthy();
      expect(screen.getByText("Avengers: Infinity War")).toBeTruthy();
    });

    // Keyboard navigation: ArrowDown selects first option, Enter navigates
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.submit(input.closest("form")!);
    expect(pushMock).toHaveBeenCalledWith("/movie/jsmoviebox/901");

    // Re-focus and click "See all results"
    fireEvent.focus(input);
    const seeAllBtn = screen.getByRole("button", {
      name: /See all results for/i,
    });
    fireEvent.click(seeAllBtn);
    expect(pushMock).toHaveBeenCalledWith("/search?q=Avengers");

    // Escape closes dropdown
    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: "Escape" });
    expect(
      screen.queryByRole("listbox", { name: "Live search suggestions" })
    ).toBeNull();
  });

  it("renders Cast & Crew tabs independently, duplicates only decorative loop track when >= 4, and pauses cleanly", () => {
    const { container } = render(<CastAndCrewStrip cast={CAST_LIST} />);

    // Cast tab selected initially; Track A + aria-hidden decorative Track B rendered because cast >= 4
    expect(screen.getByRole("tab", { name: "Cast" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getAllByText("Robert Downey Jr.")).toHaveLength(2);
    const hiddenClones = container.querySelectorAll('[aria-hidden="true"]');
    expect(hiddenClones.length).toBeGreaterThanOrEqual(4);

    // Pause toggle updates track state
    const pauseBtn = screen.getByRole("button", { name: /Pause Cast & Crew/i });
    fireEvent.click(pauseBtn);
    const track = container.querySelector(".cv-marquee-track");
    expect(track?.getAttribute("data-paused")).toBe("true");

    // Switching to Crew (< 4 crew members) renders static row with ZERO duplicate clones
    fireEvent.click(screen.getByRole("tab", { name: "Crew" }));
    expect(screen.getAllByText("Anthony Russo")).toHaveLength(1);
    expect(screen.getAllByText("Joe Russo")).toHaveLength(1);
    expect(container.querySelector(".cv-marquee-track")).toBeNull();
  });

  it("renders selectable quality cards, unavailable downloads state, and canonical ShareRow", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    render(
      <ToastProvider>
        <GuestLibraryProvider>
          <TitleDetailHero details={TEST_TITLE} playable downloads={[]} />
          <MovieMediaAvailability item={TEST_TITLE} bundle={SAMPLE_BUNDLE} />
          <ShareRow
            title={TEST_TITLE.title}
            canonicalPath="/movie/jsmoviebox/901"
          />
        </GuestLibraryProvider>
      </ToastProvider>
    );

    // Download button disabled cleanly when downloads empty
    expect(
      screen.getByRole("button", { name: "Unavailable" }).hasAttribute("disabled")
    ).toBe(true);
    expect(
      screen.getByText(
        /No unlocked authorized download options are exposed for this title/i
      )
    ).toBeTruthy();

    // Selecting 720p quality card updates Watch link
    fireEvent.click(screen.getByRole("button", { name: /720p/i }));
    const watchVariantLink = screen.getByRole("link", { name: /Watch in 720p/i });
    expect(watchVariantLink.getAttribute("href")).toContain("quality=720");

    // Copy link uses canonical path without temporary stream tokens
    const copyBtns = screen.getAllByRole("button", { name: "Copy link" });
    fireEvent.click(copyBtns[0]!);
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        expect.stringContaining("/movie/jsmoviebox/901")
      );
    });
  });
});
