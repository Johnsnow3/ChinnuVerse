"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowDown,
  CheckCircle2,
  Download,
  ExternalLink,
  Film,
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
  const inFlightLockRef = useRef(false);
  const transferStartMsRef = useRef<number>(0);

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
  const [bytesPerSec, setBytesPerSec] = useState<number>(0);
  const [totalBytes, setTotalBytes] = useState<number | undefined>(undefined);
  const [activeFileName, setActiveFileName] = useState<string | null>(null);
  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null);

  // Resolve episode/movie download variants cleanly
  useEffect(() => {
    if (!open) return;

    inFlightLockRef.current = false;
    setPhase("select");
    setErrorMsg(null);
    setLoadedBytes(0);
    setBytesPerSec(0);
    setTotalBytes(undefined);

    if (initialProvider) {
      setActiveProvider("jsmoviebox");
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
        setActiveProvider("jsmoviebox");
        const unlocked = bundle.downloads.filter(
          (d) => !d.vipLocked && d.isAvailable
        );
        setVariants(unlocked);
        setSelected(unlocked[0] ?? null);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setVariants([]);
        setErrorMsg("Unable to load available download options right now.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingVariants(false);
      });

    return () => controller.abort();
  }, [open, initialVariants, initialProvider, item.subjectId, item.detailPath, season, episode]);

  useEffect(() => {
    if (!open) return;
    const isBusy = phase === "preparing" || phase === "downloading";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isBusy) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, phase, onClose]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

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
    if (inFlightLockRef.current) return;
    if (!item.detailPath || !variant.quality) {
      setPhase("failed");
      setErrorMsg("Missing required title or quality identifier.");
      return;
    }

    inFlightLockRef.current = true;
    setPhase("preparing");
    setErrorMsg(null);
    setLoadedBytes(0);
    setBytesPerSec(0);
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
      setActiveProvider("jsmoviebox");
    } catch (err) {
      inFlightLockRef.current = false;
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
      inFlightLockRef.current = false;
      triggerNativeBrowserDownload(prepared.deliveryUrl, prepared.filename);
      updateDownloadHistoryStatus(hist.id, "handed_off");
      setPhase("handed_off");
      toast({
        title: "Download started in your browser",
        description: prepared.filename,
        tone: "success",
      });
      return;
    }

    // Tracked ReadableStream transfer with real progress, speed, & AbortController cancel
    const controller = new AbortController();
    abortRef.current = controller;
    transferStartMsRef.current = Date.now();
    setPhase("downloading");
    updateDownloadHistoryStatus(hist.id, "downloading");

    try {
      const streamRes = await fetch(prepared.deliveryUrl, {
        signal: controller.signal,
      });
      if (!streamRes.ok) {
        throw new Error(`Download stream returned HTTP ${streamRes.status}`);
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

      if (headerLen > IN_BROWSER_BLOB_LIMIT_BYTES) {
        await streamRes.body?.cancel().catch(() => {});
        inFlightLockRef.current = false;
        triggerNativeBrowserDownload(prepared.deliveryUrl, prepared.filename);
        updateDownloadHistoryStatus(hist.id, "handed_off");
        setPhase("handed_off");
        toast({
          title: "Download started in your browser",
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
            const elapsedSec = Math.max(
              0.25,
              (Date.now() - transferStartMsRef.current) / 1000
            );
            setBytesPerSec(Math.round(received / elapsedSec));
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
        title: "Download completed",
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
      inFlightLockRef.current = false;
    }
  };

  const handleStartClick = () => {
    if (!selected || inFlightLockRef.current) return;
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

  const isBusy = phase === "preparing" || phase === "downloading";
  const ringCircumference = 2 * Math.PI * 26;
  const ringOffset =
    pct !== null
      ? ringCircumference * (1 - pct / 100)
      : ringCircumference * 0.35;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Download ${item.title}`}
      className="fixed inset-0 z-[75] flex items-center justify-center overflow-hidden overscroll-contain bg-midnight/85 p-3 sm:p-4 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isBusy) {
          onClose();
        }
      }}
    >
      <div className="relative max-h-[calc(100dvh-1.5rem)] w-full max-w-lg overflow-y-auto overscroll-contain rounded-2xl border border-border-strong bg-charcoal p-5 shadow-2xl sm:p-6">
        <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-gold">
                Offline Download
              </p>
              {selected && (
                <Badge variant="outline">{selected.label}</Badge>
              )}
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
            disabled={isBusy}
            onClick={onClose}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-midnight text-warm-white transition-colors hover:border-warm-white/40 disabled:opacity-40 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          {loadingVariants ? (
            <div className="flex flex-col items-center justify-center gap-3 py-8 text-center">
              <div className="relative flex h-14 w-14 items-center justify-center rounded-full border border-border-strong bg-midnight">
                <Film className="h-5 w-5 text-cinema-red" />
                <span className="motion-safe:animate-ping absolute inset-0 rounded-full border border-cinema-red/30" />
              </div>
              <p className="text-sm text-muted">
                Checking available download qualities...
              </p>
            </div>
          ) : variants.length === 0 ? (
            <div className="rounded-xl border border-border bg-midnight p-5 text-center space-y-2">
              <Lock className="mx-auto h-6 w-6 text-muted-2" />
              <p className="text-sm font-medium text-warm-white">
                No authorized download options available
              </p>
              <p className="text-xs text-muted">
                {errorMsg ||
                  "No unlocked downloadable files are available for this title or episode right now."}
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
                  disabled={!selected || isBusy}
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
                    This {selected.label} {selected.format} movie file will stream directly through your browser&apos;s download manager so it saves smoothly without straining device memory.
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
                  disabled={isBusy}
                  onClick={() => void executeAuthorizedDownload(selected)}
                >
                  Confirm & Download
                </Button>
              </div>
            </div>
          ) : phase === "preparing" ? (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
              className="space-y-4 rounded-2xl border border-cinema-red/30 bg-midnight p-5"
            >
              <div className="flex items-center gap-4">
                <div className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-cinema-red/40 bg-cinema-red/10">
                  <Loader2 className="h-6 w-6 animate-spin text-cinema-red" />
                  <span
                    aria-hidden="true"
                    className="motion-safe:animate-ping absolute inset-1 rounded-full border border-cinema-red/30"
                  />
                </div>
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-semibold text-warm-white">
                    Preparing your download...
                  </p>
                  <p className="truncate text-xs text-muted">
                    Resolving {selected?.label ?? "video"} {selected?.format ?? "MP4"} stream link
                  </p>
                </div>
              </div>

              <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-charcoal">
                <div className="cv-download-sweep motion-reduce:hidden h-full w-1/2 rounded-full bg-gradient-to-r from-transparent via-cinema-red to-gold" />
              </div>

              <div className="flex items-center justify-between text-[11px] text-muted">
                <span className="text-gold font-medium">1. Preparing</span>
                <span>2. Starting</span>
                <span>3. Saving</span>
              </div>
            </motion.div>
          ) : phase === "downloading" ? (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
              className="space-y-4 rounded-2xl border border-cinema-red/35 bg-midnight p-5"
            >
              <div className="flex items-center gap-4">
                <div className="relative flex h-16 w-16 shrink-0 items-center justify-center">
                  <svg viewBox="0 0 64 64" className="h-16 w-16 -rotate-90">
                    <circle
                      cx="32"
                      cy="32"
                      r="26"
                      fill="none"
                      stroke="rgba(255,255,255,0.1)"
                      strokeWidth="4"
                    />
                    <circle
                      cx="32"
                      cy="32"
                      r="26"
                      fill="none"
                      stroke="#C91D2E"
                      strokeWidth="4"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringOffset}
                      className="transition-[stroke-dashoffset] duration-300"
                    />
                  </svg>
                  <span className="absolute text-xs font-bold text-warm-white tabular-nums">
                    {pct !== null ? `${pct}%` : "..."}
                  </span>
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-cinema-red">
                      Downloading Movie
                    </span>
                    {bytesPerSec > 0 && (
                      <span className="text-[11px] font-medium text-gold tabular-nums">
                        {formatBytes(bytesPerSec)}/s
                      </span>
                    )}
                  </div>
                  <p className="truncate text-sm font-medium text-warm-white">
                    {activeFileName}
                  </p>
                  <p className="text-xs text-muted tabular-nums">
                    {formatBytes(loadedBytes) || "0 KB"}
                    {totalBytes ? ` / ${formatBytes(totalBytes)}` : ""}
                  </p>
                </div>
              </div>

              <div className="relative h-2 w-full overflow-hidden rounded-full bg-charcoal">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cinema-red to-gold transition-all duration-300"
                  style={{ width: `${pct ?? 25}%` }}
                />
                <div
                  aria-hidden="true"
                  className="cv-download-sweep motion-reduce:hidden pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/25 to-transparent"
                />
              </div>

              <div className="flex items-center justify-end">
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => abortRef.current?.abort()}
                >
                  Cancel Download
                </Button>
              </div>
            </motion.div>
          ) : phase === "handed_off" ? (
            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.25 }}
              className="space-y-4 rounded-2xl border border-gold/35 bg-midnight p-5"
            >
              <div className="flex items-center gap-4">
                <div className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-cinema-red/40 bg-gradient-to-br from-cinema-red/20 to-gold/15 text-cinema-red">
                  <motion.div
                    animate={{ y: [-2, 3, -2] }}
                    transition={{
                      repeat: Infinity,
                      duration: 1.6,
                      ease: "easeInOut",
                    }}
                  >
                    <ArrowDown className="h-6 w-6" />
                  </motion.div>
                  <span
                    aria-hidden="true"
                    className="motion-safe:animate-ping absolute inset-0 rounded-full border border-cinema-red/30"
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="gold">Browser Transfer Started</Badge>
                    {selected && (
                      <span className="text-[11px] font-medium text-muted">
                        {selected.label} · {selected.format}
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-bold text-warm-white">
                    Download started in your browser
                  </p>
                </div>
              </div>

              <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-charcoal">
                <div className="cv-download-sweep motion-reduce:hidden h-full w-1/2 rounded-full bg-gradient-to-r from-transparent via-cinema-red to-gold" />
              </div>

              <div className="space-y-1.5 rounded-xl border border-border bg-charcoal/60 p-3 text-xs">
                <p className="truncate font-medium text-warm-white">
                  {activeFileName}
                </p>
                <p className="text-muted leading-relaxed">
                  {totalBytes
                    ? `File size: ${formatBytes(totalBytes)}. `
                    : ""}
                  Your browser&apos;s download manager now handles transfer speed, pause/resume, and saving to your device.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setPhase("select")}
                >
                  Other Qualities
                </Button>
                <div className="flex items-center gap-2">
                  <Link
                    href="/downloads"
                    onClick={onClose}
                    className={buttonVariants({ variant: "secondary", size: "sm" })}
                  >
                    History
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                  <Button variant="primary" size="sm" onClick={onClose}>
                    Done
                  </Button>
                </div>
              </div>
            </motion.div>
          ) : phase === "completed" ? (
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.25 }}
              className="space-y-4 rounded-2xl border border-success/40 bg-midnight p-5 text-center"
            >
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-success/40 bg-success/15 text-success shadow-[0_0_24px_rgba(94,190,134,0.25)]">
                <CheckCircle2 className="h-7 w-7" />
              </div>
              <div className="space-y-1">
                <p className="text-base font-bold text-warm-white">
                  Download Completed
                </p>
                <p className="truncate text-xs text-muted">{activeFileName}</p>
                {totalBytes && (
                  <p className="text-[11px] text-success tabular-nums">
                    Saved {formatBytes(totalBytes)}
                  </p>
                )}
              </div>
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
            </motion.div>
          ) : (
            <div className="space-y-3 rounded-2xl border border-error/40 bg-midnight p-5 text-center">
              <AlertTriangle className="mx-auto h-6 w-6 text-error" />
              <p className="text-sm font-semibold text-warm-white">
                {phase === "cancelled" ? "Download Cancelled" : "Download Failed"}
              </p>
              <p className="text-xs text-muted">
                {errorMsg ||
                  (phase === "cancelled"
                    ? "The transfer was cancelled before completion."
                    : "The download link may have expired or been interrupted.")}
              </p>
              <div className="flex justify-center gap-2 pt-1">
                {selected && (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={isBusy}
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
