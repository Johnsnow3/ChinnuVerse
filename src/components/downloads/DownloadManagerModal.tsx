"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  HardDrive,
  Loader2,
  Lock,
  RefreshCw,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button, buttonVariants } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import {
  formatBytes,
  IN_BROWSER_BLOB_LIMIT_BYTES,
  LARGE_FILE_WARNING_BYTES,
  recordDownloadHistory,
  updateDownloadHistoryStatus,
} from "@/lib/downloads/history-store";
import { cn } from "@/lib/utils";
import type { DownloadVariant, MediaResolutionBundle, MovieCard } from "@/types/media";

export interface DownloadManagerModalProps {
  open: boolean;
  onClose: () => void;
  item: MovieCard;
  season?: number;
  episode?: number;
  initialVariants?: DownloadVariant[];
  initialProvider?: MovieCard["provider"];
}

type ModalPhase =
  | "select"
  | "confirm_large"
  | "preparing"
  | "downloading"
  | "handed_off"
  | "completed"
  | "failed"
  | "cancelled";

interface PreparedDownloadResponse {
  authorized: boolean;
  provider?: MovieCard["provider"];
  fallbackUsed?: boolean;
  endpointLabel?: string;
  filename: string;
  qualityLabel: string;
  format: string;
  sizeBytes?: number;
  deliveryUrl: string;
}

export function DownloadManagerModal({
  open,
  onClose,
  item,
  season = 0,
  episode = 0,
  initialVariants,
  initialProvider,
}: DownloadManagerModalProps) {
  const { toast } = useToast();
  const abortRef = useRef<AbortController | null>(null);

  const [variants, setVariants] = useState<DownloadVariant[]>(
    initialVariants ?? []
  );
  const [activeProvider, setActiveProvider] = useState<MovieCard["provider"]>(
    initialProvider ?? "jsmoviebox"
  );
  const [loadingVariants, setLoadingVariants] = useState(false);
  const [selected, setSelected] = useState<DownloadVariant | null>(
    initialVariants?.[0] ?? null
  );
  const [phase, setPhase] = useState<ModalPhase>("select");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loadedBytes, setLoadedBytes] = useState(0);
  const [totalBytes, setTotalBytes] = useState<number | undefined>(undefined);
  const [activeFileName, setActiveFileName] = useState<string | null>(null);
  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null);

  // Resolve episode/movie download variants strictly via configured primary provider
  useEffect(() => {
    if (!open) return;

    setPhase("select");
    setErrorMsg(null);
    setLoadedBytes(0);
    setTotalBytes(undefined);

    if (initialProvider) {
      setActiveProvider(initialProvider);
    }

    if (initialVariants) {
      setVariants(initialVariants);
      setSelected(initialVariants[0] ?? null);
      return;
    }

    if (!item.detailPath) {
      setVariants([]);
      setSelected(null);
      return;
    }

    const controller = new AbortController();
    setLoadingVariants(true);

    const qs = new URLSearchParams({
      subjectId: item.subjectId,
      detailPath: item.detailPath,
      season: String(season),
      episode: String(episode),
    });

    fetch(`/api/media/resolve?${qs.toString()}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as MediaResolutionBundle;
      })
      .then((bundle) => {
        if (controller.signal.aborted) return;
        if (bundle.provider) {
          setActiveProvider(bundle.provider);
        }
        const unlocked = bundle.downloads.filter(
          (d) => !d.vipLocked && d.isAvailable
        );
        setVariants(unlocked);
        setSelected(unlocked[0] ?? null);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setVariants([]);
        setErrorMsg("Unable to fetch available download options from the primary provider right now.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingVariants(false);
      });

    return () => controller.abort();
  }, [open, initialVariants, initialProvider, item.subjectId, item.detailPath, season, episode]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && phase !== "downloading") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, phase, onClose]);

  if (!open) return null;

  const triggerNativeBrowserDownload = (url: string, filename: string) => {
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.rel = "noopener noreferrer";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  };

  const executeAuthorizedDownload = async (variant: DownloadVariant) => {
    if (!item.detailPath || !variant.quality) {
      setPhase("failed");
      setErrorMsg("Missing required title or quality identifier.");
      return;
    }

    setPhase("preparing");
    setErrorMsg(null);
    setLoadedBytes(0);
    setTotalBytes(variant.sizeBytes);

    let prepared: PreparedDownloadResponse;
    try {
      const res = await fetch("/api/downloads/prepare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subjectId: item.subjectId,
          detailPath: item.detailPath,
          season,
          episode,
          quality: variant.quality,
        }),
      });
      const json = (await res.json()) as PreparedDownloadResponse & {
        error?: string;
      };
      if (!res.ok || !json.authorized || !json.deliveryUrl) {
        throw new Error(json.error || `Authorization failed (HTTP ${res.status})`);
      }
      prepared = json;
      if (json.provider) {
        setActiveProvider(json.provider);
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Download authorization failed.";
      setPhase("failed");
      setErrorMsg(msg);
      recordDownloadHistory({
        provider: activeProvider,
        subjectId: item.subjectId,
        detailPath: item.detailPath,
        mediaType: item.mediaType,
        titleSnapshot: item.title,
        season: season || undefined,
        episode: episode || undefined,
        qualityLabel: variant.label,
        format: variant.format,
        sizeBytes: variant.sizeBytes,
        fileName: `${item.title}_${variant.label}.mp4`,
        status: "failed",
        errorCode: "PREPARE_FAILED",
      });
      return;
    }

    setActiveFileName(prepared.filename);
    const knownSize = prepared.sizeBytes ?? variant.sizeBytes;
    setTotalBytes(knownSize);

    const resolvedProvider = prepared.provider ?? activeProvider;

    const hist = recordDownloadHistory({
      provider: resolvedProvider,
      subjectId: item.subjectId,
      detailPath: item.detailPath,
      mediaType: item.mediaType,
      titleSnapshot: item.title,
      season: season || undefined,
      episode: episode || undefined,
      qualityLabel: prepared.qualityLabel,
      format: prepared.format,
      sizeBytes: knownSize,
      fileName: prepared.filename,
      status: "started",
    });
    setActiveHistoryId(hist.id);

    // Large files (> 250 MB or unknown size) hand off directly to browser/OS download manager
    const useTrackedStream =
      typeof knownSize === "number" &&
      knownSize > 0 &&
      knownSize <= IN_BROWSER_BLOB_LIMIT_BYTES;

    if (!useTrackedStream) {
      triggerNativeBrowserDownload(prepared.deliveryUrl, prepared.filename);
      updateDownloadHistoryStatus(hist.id, "handed_off");
      setPhase("handed_off");
      toast({
        title: "Download handed off to browser",
        description: prepared.filename,
        tone: "success",
      });
      return;
    }

    // Tracked ReadableStream transfer with real progress & AbortController cancel
    const controller = new AbortController();
    abortRef.current = controller;
    setPhase("downloading");
    updateDownloadHistoryStatus(hist.id, "downloading");

    try {
      const streamRes = await fetch(prepared.deliveryUrl, {
        signal: controller.signal,
      });
      if (!streamRes.ok) {
        throw new Error(`Upstream file returned HTTP ${streamRes.status}`);
      }

      const ct = (streamRes.headers.get("content-type") || "").toLowerCase();
      if (ct.includes("text/html") || ct.includes("application/json") || ct.startsWith("text/")) {
        await streamRes.body?.cancel().catch(() => {});
        throw new Error(
          `Download host returned ${ct || "non-media"} instead of a video stream. Please retry.`
        );
      }

      const headerLen = Number(streamRes.headers.get("content-length") || "0");
      if (headerLen > 0) setTotalBytes(headerLen);

      // Guard against buffering unexpected huge payloads in JS heap if upstream metadata omitted/understated size
      if (headerLen > IN_BROWSER_BLOB_LIMIT_BYTES) {
        await streamRes.body?.cancel().catch(() => {});
        triggerNativeBrowserDownload(prepared.deliveryUrl, prepared.filename);
        updateDownloadHistoryStatus(hist.id, "handed_off");
        setPhase("handed_off");
        toast({
          title: "Download handed off to browser",
          description: prepared.filename,
          tone: "success",
        });
        return;
      }

      if (!streamRes.body || typeof streamRes.body.getReader !== "function") {
        const blob = await streamRes.blob();
        const objUrl = URL.createObjectURL(blob);
        triggerNativeBrowserDownload(objUrl, prepared.filename);
        setTimeout(() => URL.revokeObjectURL(objUrl), 5000);
      } else {
        const reader = streamRes.body.getReader();
        const chunks: Uint8Array[] = [];
        let received = 0;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value);
            received += value.byteLength;
            setLoadedBytes(received);
          }
        }

        const blob = new Blob(chunks as BlobPart[], {
          type: streamRes.headers.get("content-type") || "video/mp4",
        });
        const objUrl = URL.createObjectURL(blob);
        triggerNativeBrowserDownload(objUrl, prepared.filename);
        setTimeout(() => URL.revokeObjectURL(objUrl), 5000);
      }

      updateDownloadHistoryStatus(hist.id, "completed");
      setPhase("completed");
      toast({
        title: "Download ready",
        description: prepared.filename,
        tone: "success",
      });
    } catch (err) {
      if (controller.signal.aborted) {
        updateDownloadHistoryStatus(hist.id, "cancelled", "USER_CANCELLED");
        setPhase("cancelled");
        toast({ title: "Download cancelled", tone: "info" });
      } else {
        const msg =
          err instanceof Error ? err.message : "Download transfer interrupted.";
        updateDownloadHistoryStatus(hist.id, "failed", "TRANSFER_ERROR");
        setErrorMsg(msg);
        setPhase("failed");
      }
    } finally {
      abortRef.current = null;
    }
  };

  const handleStartClick = () => {
    if (!selected) return;
    if (
      selected.sizeBytes &&
      selected.sizeBytes >= LARGE_FILE_WARNING_BYTES
    ) {
      setPhase("confirm_large");
      return;
    }
    void executeAuthorizedDownload(selected);
  };

  const pct =
    totalBytes && totalBytes > 0
      ? Math.min(100, Math.round((loadedBytes / totalBytes) * 100))
      : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Download ${item.title}`}
      className="fixed inset-0 z-[75] flex items-center justify-center bg-midnight/85 p-4 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget && phase !== "downloading") {
          onClose();
        }
      }}
    >
      <div className="relative w-full max-w-lg rounded-2xl border border-border-strong bg-charcoal p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-gold">
                Authorized Download
              </p>
              <Badge variant="outline">
                {activeProvider === "jsmoviebox" ? "JSMovieBox" : "MovieBox"}
              </Badge>
            </div>
            <h2 className="mt-1 truncate text-lg font-bold text-warm-white">
              {item.title}
              {item.mediaType === "series" && season && episode
                ? ` · S${season} E${episode}`
                : ""}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close download modal"
            disabled={phase === "downloading"}
            onClick={onClose}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-midnight text-warm-white disabled:opacity-40 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          {loadingVariants ? (
            <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted">
              <Loader2 className="h-5 w-5 animate-spin text-cinema-red" />
              Checking authorized download options...
            </div>
          ) : variants.length === 0 ? (
            <div className="rounded-xl border border-border bg-midnight p-5 text-center space-y-2">
              <Lock className="mx-auto h-6 w-6 text-muted-2" />
              <p className="text-sm font-medium text-warm-white">
                No authorized download options available
              </p>
              <p className="text-xs text-muted">
                {errorMsg ||
                  "The upstream provider does not currently expose unlocked downloadable files for this title or episode."}
              </p>
            </div>
          ) : phase === "select" ? (
            <>
              <div className="space-y-2">
                <span className="text-xs font-medium text-muted">
                  Select an available quality:
                </span>
                <div className="grid gap-2">
                  {variants.map((v) => {
                    const sz = formatBytes(v.sizeBytes);
                    const isSelected = selected?.id === v.id;
                    return (
                      <button
                        key={v.id || v.label}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => setSelected(v)}
                        className={cn(
                          "flex items-center justify-between rounded-xl border p-3.5 text-left transition-colors cursor-pointer",
                          isSelected
                            ? "border-cinema-red bg-cinema-red/15"
                            : "border-border bg-midnight hover:border-border-strong"
                        )}
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="font-semibold text-sm text-warm-white">
                            {v.label}
                          </span>
                          <Badge variant="outline">{v.format}</Badge>
                          {v.codec && (
                            <Badge variant="neutral">{v.codec}</Badge>
                          )}
                        </div>
                        <span className="text-xs text-muted tabular-nums">
                          {sz ?? "Size unknown"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <Link
                  href="/downloads"
                  onClick={onClose}
                  className="text-xs text-muted hover:text-warm-white"
                >
                  View download history →
                </Link>
                <Button
                  variant="primary"
                  disabled={!selected}
                  onClick={handleStartClick}
                >
                  <Download className="h-4 w-4" />
                  Download {selected?.label}
                </Button>
              </div>
            </>
          ) : phase === "confirm_large" && selected ? (
            <div className="space-y-4 rounded-xl border border-gold/40 bg-midnight p-5">
              <div className="flex items-start gap-3">
                <HardDrive className="mt-0.5 h-5 w-5 shrink-0 text-gold" />
                <div className="space-y-1">
                  <h3 className="text-sm font-semibold text-warm-white">
                    Confirm Large File Download ({formatBytes(selected.sizeBytes)})
                  </h3>
                  <p className="text-xs leading-relaxed text-muted">
                    This {selected.label} {selected.format} file will stream directly through your browser&apos;s native download manager so it saves safely to disk without buffering in memory. Ensure sufficient storage and a stable connection.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap justify-end gap-2.5">
                <Button variant="secondary" size="sm" onClick={() => setPhase("select")}>
                  Choose Another Quality
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => void executeAuthorizedDownload(selected)}
                >
                  Confirm & Download
                </Button>
              </div>
            </div>
          ) : phase === "preparing" ? (
            <div className="flex items-center justify-center gap-2.5 py-8 text-sm text-warm-white">
              <Loader2 className="h-5 w-5 animate-spin text-cinema-red" />
              Authorizing download and preparing filename...
            </div>
          ) : phase === "downloading" ? (
            <div className="space-y-4 rounded-xl border border-border bg-midnight p-5">
              <div className="flex items-center justify-between text-xs">
                <span className="truncate font-medium text-warm-white">
                  {activeFileName}
                </span>
                <span className="text-gold tabular-nums">
                  {pct !== null ? `${pct}%` : "Downloading..."}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-charcoal">
                <div
                  className="h-full bg-cinema-red transition-all"
                  style={{ width: `${pct ?? 25}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-xs text-muted">
                <span className="tabular-nums">
                  {formatBytes(loadedBytes) || "0 KB"}
                  {totalBytes ? ` / ${formatBytes(totalBytes)}` : ""}
                </span>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => abortRef.current?.abort()}
                >
                  Cancel Download
                </Button>
              </div>
            </div>
          ) : phase === "handed_off" ? (
            <div className="space-y-3 rounded-xl border border-success/35 bg-midnight p-5">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success" />
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-warm-white">
                    Handed off to your browser&apos;s download manager
                  </p>
                  <p className="text-xs text-muted">
                    File: <span className="text-warm-white">{activeFileName}</span>. Your browser/OS now handles transfer progress, pause, and completion outside this tab. On iOS Safari, tap &ldquo;Download Linked File&rdquo; if prompted to preview.
                  </p>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <Link
                  href="/downloads"
                  onClick={onClose}
                  className={buttonVariants({ variant: "secondary", size: "sm" })}
                >
                  Open Download History
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          ) : phase === "completed" ? (
            <div className="space-y-3 rounded-xl border border-success/35 bg-midnight p-5 text-center">
              <CheckCircle2 className="mx-auto h-7 w-7 text-success" />
              <p className="text-sm font-semibold text-warm-white">
                Download Completed
              </p>
              <p className="text-xs text-muted">{activeFileName}</p>
              <div className="flex justify-center gap-2 pt-1">
                <Link
                  href="/downloads"
                  onClick={onClose}
                  className={buttonVariants({ variant: "secondary", size: "sm" })}
                >
                  Download History
                </Link>
                <Button variant="primary" size="sm" onClick={onClose}>
                  Done
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3 rounded-xl border border-error/40 bg-midnight p-5 text-center">
              <AlertTriangle className="mx-auto h-6 w-6 text-error" />
              <p className="text-sm font-semibold text-warm-white">
                {phase === "cancelled" ? "Download Cancelled" : "Download Failed"}
              </p>
              <p className="text-xs text-muted">
                {errorMsg ||
                  (phase === "cancelled"
                    ? "The transfer was cancelled before completion."
                    : "The upstream link may have expired or been interrupted.")}
              </p>
              <div className="flex justify-center gap-2 pt-1">
                {selected && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => void executeAuthorizedDownload(selected)}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Retry
                  </Button>
                )}
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setPhase("select");
                    setErrorMsg(null);
                    void activeHistoryId;
                  }}
                >
                  Back to Qualities
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
