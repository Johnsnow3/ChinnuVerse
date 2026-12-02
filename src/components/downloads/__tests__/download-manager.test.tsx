// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { GuestLibraryProvider } from "@/components/providers/GuestLibraryProvider";
import { DownloadManagerModal } from "@/components/downloads/DownloadManagerModal";
import DownloadsPage from "@/app/downloads/page";
import { readDownloadHistory } from "@/lib/downloads/history-store";
import type { DownloadVariant, MovieCard } from "@/types/media";

vi.mock("next/navigation", () => ({
  usePathname: () => "/downloads",
}));

const SAMPLE_MOVIE: MovieCard = {
  id: "moviebox:5390197429792821032",
  provider: "moviebox",
  providerId: "5390197429792821032",
  subjectId: "5390197429792821032",
  detailPath: "titanic-m7a9yt0abq6",
  title: "Titanic",
  year: 1997,
  genres: ["Drama"],
  mediaType: "movie",
  hasResource: true,
};

const SMALL_VARIANT: DownloadVariant = {
  id: "dl-360",
  label: "360p",
  quality: 360,
  format: "MP4",
  codec: "h264",
  sizeBytes: 120 * 1024 * 1024, // 120 MB <= 250 MB tracked stream threshold
  url: "https://proxy.cinemind.name.ng/api/proxy-download?url=small",
  vipLocked: false,
  isAvailable: true,
};

const LARGE_VARIANT: DownloadVariant = {
  id: "dl-720",
  label: "720p",
  quality: 720,
  format: "MP4",
  codec: "h264",
  sizeBytes: 900 * 1024 * 1024, // 900 MB >= 500 MB warning threshold
  url: "https://proxy.cinemind.name.ng/api/proxy-download?url=large",
  vipLocked: false,
  isAvailable: true,
};

describe("M7 DownloadManagerModal & /downloads History", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    URL.createObjectURL = vi.fn(() => "blob:chinnuverse-test");
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    cleanup();
  });

  it("shows unavailable state when no authorized variants exist", () => {
    render(
      <ToastProvider>
        <DownloadManagerModal
          open
          onClose={() => {}}
          item={SAMPLE_MOVIE}
          initialVariants={[]}
        />
      </ToastProvider>
    );

    expect(
      screen.getByText("No authorized download options available")
    ).toBeTruthy();
  });

  it("requires large-file confirmation and hands off >250MB downloads cleanly", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          authorized: true,
          filename: "Titanic_1997_720p.mp4",
          qualityLabel: "720p",
          format: "MP4",
          sizeBytes: LARGE_VARIANT.sizeBytes,
          deliveryUrl: LARGE_VARIANT.url,
        }),
        { status: 200 }
      )
    );

    render(
      <ToastProvider>
        <DownloadManagerModal
          open
          onClose={() => {}}
          item={SAMPLE_MOVIE}
          initialVariants={[LARGE_VARIANT]}
        />
      </ToastProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: /Download 720p/i }));
    expect(screen.getByText(/Confirm Large File Download/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Confirm & Download/i }));
    await waitFor(() => {
      expect(
        screen.getAllByText("Download started in your browser").length
      ).toBeGreaterThan(0);
    });

    const hist = readDownloadHistory();
    expect(hist[0]?.status).toBe("handed_off");
    expect(hist[0]?.fileName).toBe("Titanic_1997_720p.mp4");
  });

  it("tracks ReadableStream download progress and supports AbortController cancel", async () => {
    let readerAborted = false;
    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.includes("/api/downloads/prepare")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              authorized: true,
              filename: "Titanic_1997_360p.mp4",
              qualityLabel: "360p",
              format: "MP4",
              sizeBytes: SMALL_VARIANT.sizeBytes,
              deliveryUrl: SMALL_VARIANT.url,
            }),
            { status: 200 }
          )
        );
      }

      const signal = init?.signal as AbortSignal | undefined;
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array(1024 * 1024));
          signal?.addEventListener("abort", () => {
            readerAborted = true;
            controller.error(new DOMException("Aborted", "AbortError"));
          });
        },
      });
      return Promise.resolve(
        new Response(stream, {
          status: 200,
          headers: {
            "content-length": String(SMALL_VARIANT.sizeBytes),
            "content-type": "video/mp4",
          },
        })
      );
    });

    render(
      <ToastProvider>
        <DownloadManagerModal
          open
          onClose={() => {}}
          item={SAMPLE_MOVIE}
          initialVariants={[SMALL_VARIANT]}
        />
      </ToastProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: /Download 360p/i }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Cancel Download/i })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Cancel Download/i }));

    await waitFor(() => {
      expect(readerAborted).toBe(true);
      expect(screen.getByText("Download Cancelled")).toBeTruthy();
    });
    expect(readDownloadHistory()[0]?.status).toBe("cancelled");
  });

  it("handles authorization failure with Retry and renders /downloads history + Clear History", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "Variant locked" }), {
          status: 403,
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            authorized: true,
            filename: "Titanic_1997_360p.mp4",
            qualityLabel: "360p",
            format: "MP4",
            sizeBytes: LARGE_VARIANT.sizeBytes,
            deliveryUrl: LARGE_VARIANT.url,
          }),
          { status: 200 }
        )
      );

    render(
      <ToastProvider>
        <DownloadManagerModal
          open
          onClose={() => {}}
          item={SAMPLE_MOVIE}
          initialVariants={[SMALL_VARIANT]}
        />
      </ToastProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: /Download 360p/i }));
    await waitFor(() => {
      expect(screen.getByText("Download Failed")).toBeTruthy();
      expect(screen.getByText("Variant locked")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));
    await waitFor(() => {
      expect(
        screen.getAllByText("Download started in your browser").length
      ).toBeGreaterThan(0);
    });

    // Now render /downloads page and verify history + Clear History
    cleanup();
    render(
      <ToastProvider>
        <GuestLibraryProvider>
          <DownloadsPage />
        </GuestLibraryProvider>
      </ToastProvider>
    );
    expect(screen.getAllByText("Titanic").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: /Clear History/i }));
    await waitFor(() => {
      expect(screen.getByText("No download history yet")).toBeTruthy();
    });
  });

  it("resolves downloads via jsmoviebox even when item.provider is stale and rejects non-media JSON/HTML bodies", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/api/media/resolve")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              provider: "jsmoviebox",
              subjectId: SAMPLE_MOVIE.subjectId,
              detailPath: SAMPLE_MOVIE.detailPath,
              season: 0,
              episode: 0,
              hasResource: true,
              limited: false,
              streams: [],
              downloads: [
                {
                  ...SMALL_VARIANT,
                  url: "https://proxy.fastdevelopers.in/api/proxy-download?url=small",
                },
              ],
              captions: [],
            }),
            { status: 200 }
          )
        );
      }
      if (url.includes("/api/downloads/prepare")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              authorized: true,
              provider: "jsmoviebox",
              filename: "Titanic_1997_360p.mp4",
              qualityLabel: "360p",
              format: "MP4",
              sizeBytes: SMALL_VARIANT.sizeBytes,
              deliveryUrl:
                "https://proxy.fastdevelopers.in/api/proxy-download?url=small&name=Titanic_1997_360p",
            }),
            { status: 200 }
          )
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ error: "Upstream error JSON" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      );
    });

    render(
      <ToastProvider>
        <DownloadManagerModal
          open
          onClose={() => {}}
          item={{ ...SAMPLE_MOVIE, provider: "moviebox" }}
        />
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Offline Download")).toBeTruthy();
      expect(screen.queryByText(/JSMovieBox/i)).toBeNull();
      expect(screen.queryByText(/MovieBox/i)).toBeNull();
    });

    fireEvent.click(screen.getByRole("button", { name: /Download 360p/i }));

    await waitFor(() => {
      expect(screen.getByText("Download Failed")).toBeTruthy();
      expect(
        screen.getByText(/returned application\/json instead of a video stream/i)
      ).toBeTruthy();
    });

    expect(readDownloadHistory()[0]?.provider).toBe("jsmoviebox");
  });
});
