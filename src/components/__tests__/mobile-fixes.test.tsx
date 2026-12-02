// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { HomeSearchSpotlight } from "@/components/home/HomeSearchSpotlight";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { TelegramJoinModal } from "@/components/layout/TelegramJoinModal";
import { TitleDetailHero } from "@/components/detail/TitleDetailHero";
import { DownloadManagerModal } from "@/components/downloads/DownloadManagerModal";
import { GuestLibraryProvider } from "@/components/providers/GuestLibraryProvider";
import { ToastProvider } from "@/components/ui/ToastProvider";
import type { TitleDetails } from "@/types/media";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

const SAMPLE_DETAILS: TitleDetails = {
  id: "jsmoviebox:999",
  provider: "jsmoviebox",
  providerId: "999",
  subjectId: "999",
  detailPath: "savi-999",
  title: "Savi",
  year: 2024,
  rating: 5.8,
  durationSeconds: 7560,
  country: "India",
  genres: ["Action", "Crime", "Drama"],
  mediaType: "movie",
  overview: "Test title overview.",
  hasResource: true,
  cast: [],
  seasons: [],
  keywords: [],
};

describe("Mobile UI, Telegram Modal, Details Navigation & Download Guard Regressions", () => {
  beforeEach(() => {
    localStorage.clear();
    document.body.style.overflow = "";
    document.body.style.position = "";
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    document.body.style.overflow = "";
    document.body.style.position = "";
  });

  it("keeps HomeSearchSpotlight form, shrinking input, and Search button contained within card bounds", () => {
    render(<HomeSearchSpotlight popularSearches={["Inception", "Titanic"]} />);
    const input = screen.getByLabelText("Search titles from homepage");
    const form = input.closest("form")!;
    const submitBtn = screen.getByRole("button", { name: "Search" });

    expect(form.className).toContain("w-full");
    expect(form.className).toContain("min-w-0");
    expect(form.className).toContain("max-w-full");
    expect(input.className).toContain("min-w-0");
    expect(input.className).toContain("w-0");
    expect(input.className).toContain("flex-1");
    expect(submitBtn.className).toContain("shrink-0");
  });

  it("renders full ChinnuVerse navbar wordmark visibly without mobile collapse", () => {
    render(
      <GuestLibraryProvider>
        <SiteHeader />
      </GuestLibraryProvider>
    );

    const homeLink = screen.getByRole("link", { name: "ChinnuVerse Home" });
    expect(homeLink.textContent).toContain("hinnuVerse");
    expect(homeLink.innerHTML).not.toContain("min-[370px]:hidden");
  });

  it("closes TelegramJoinModal when clicking top-right X button and unlocks mobile body scroll", () => {
    render(<TelegramJoinModal defaultOpenForTest />);

    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(document.body.style.overflow).toBe("hidden");
    expect(document.body.style.position).toBe("fixed");

    const closeBtn = screen.getByRole("button", {
      name: "Close Telegram banner",
    });
    expect(closeBtn.className).toContain("z-20");

    fireEvent.click(closeBtn);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.body.style.overflow).toBe("");
    expect(document.body.style.position).toBe("");
  });

  it("removes Breadcrumb row from TitleDetailHero and routes Back directly to Home (/)", () => {
    render(
      <ToastProvider>
        <GuestLibraryProvider>
          <TitleDetailHero details={SAMPLE_DETAILS} playable />
        </GuestLibraryProvider>
      </ToastProvider>
    );

    expect(screen.queryByRole("navigation", { name: "Breadcrumb" })).toBeNull();
    const backLink = screen.getByRole("link", { name: "Back" });
    expect(backLink.getAttribute("href")).toBe("/");
  });

  it("prevents duplicate prepare requests on rapid double-clicks in DownloadManagerModal", async () => {
    let resolvePrepare!: (value: Response) => void;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(
      () =>
        new Promise<Response>((res) => {
          resolvePrepare = res;
        })
    );

    render(
      <ToastProvider>
        <DownloadManagerModal
          open
          onClose={() => {}}
          item={SAMPLE_DETAILS}
          initialVariants={[
            {
              id: "480",
              label: "480p",
              quality: 480,
              format: "MP4",
              codec: "h264",
              sizeBytes: 120 * 1024 * 1024,
              url: "https://proxy.fastdevelopers.in/api/proxy-download?url=ok",
              vipLocked: false,
              isAvailable: true,
            },
          ]}
        />
      </ToastProvider>
    );

    const downloadBtn = screen.getByRole("button", { name: /Download 480p/i });
    fireEvent.click(downloadBtn);
    fireEvent.click(downloadBtn);

    expect(fetchSpy).toHaveBeenCalledTimes(1);

    resolvePrepare(
      new Response(JSON.stringify({ error: "Cancelled test" }), { status: 500 })
    );
    await waitFor(() => {
      expect(screen.getByText("Download Failed")).toBeTruthy();
    });
  });
});
