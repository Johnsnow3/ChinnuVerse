"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Download, Loader2, Save, Shield, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { useToast } from "@/components/ui/ToastProvider";
import { useGuestLibrary } from "@/components/providers/GuestLibraryProvider";
import type { SubtitleFontSize } from "@/lib/playback/progress-store";

const AVATAR_PRESETS = [
  "/brand/icon-192.png",
  "/brand/logo-transparent.png",
];

export default function ProfileSettingsPage() {
  const { toast } = useToast();
  const {
    user,
    profile,
    preferences,
    watchlist,
    watched,
    progressEntries,
    downloadHistory,
    updateProfileSettings,
    clearLibraryScope,
  } = useGuestLibrary();

  const [displayName, setDisplayName] = useState(profile?.displayName || "");
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatarUrl || "");
  const [preferredQuality, setPreferredQuality] = useState<string>(
    preferences.preferredQuality ? String(preferences.preferredQuality) : "auto"
  );
  const [subtitleLang, setSubtitleLang] = useState(
    preferences.subtitleLanguage || ""
  );
  const [fontSize, setFontSize] = useState<SubtitleFontSize>(
    preferences.subtitleFontSize
  );
  const [bgOpacity, setBgOpacity] = useState<number>(
    preferences.subtitleBgOpacity
  );
  const [autoplayNext, setAutoplayNext] = useState<boolean>(
    preferences.autoplayNext
  );
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(
    preferences.playbackSpeed
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (profile?.displayName) setDisplayName(profile.displayName);
    if (profile?.avatarUrl !== undefined) setAvatarUrl(profile.avatarUrl || "");
  }, [profile]);

  useEffect(() => {
    setPreferredQuality(
      preferences.preferredQuality ? String(preferences.preferredQuality) : "auto"
    );
    setSubtitleLang(preferences.subtitleLanguage || "");
    setFontSize(preferences.subtitleFontSize);
    setBgOpacity(preferences.subtitleBgOpacity);
    setAutoplayNext(preferences.autoplayNext);
    setPlaybackSpeed(preferences.playbackSpeed);
  }, [preferences]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const parsedQ =
      preferredQuality === "auto"
        ? null
        : (Number(preferredQuality) as 360 | 480 | 720 | 1080);

    const res = await updateProfileSettings({
      ...(user
        ? {
            displayName: displayName.trim() || undefined,
            avatarUrl: avatarUrl.trim() || null,
          }
        : {}),
      preferences: {
        preferredQuality: parsedQ,
        subtitleLanguage: subtitleLang.trim() || null,
        subtitleFontSize: fontSize,
        subtitleBgOpacity: bgOpacity,
        autoplayNext,
        playbackSpeed,
      },
    });
    setSaving(false);

    if (!res.ok) {
      toast({
        title: "Unable to save settings",
        description: res.error,
        tone: "error",
      });
      return;
    }

    toast({
      title: user ? "Profile & preferences synced" : "Local preferences saved",
      tone: "success",
    });
  };

  const handleExportData = () => {
    if (user) {
      window.location.href = "/api/library/export";
      return;
    }

    const payload = {
      exportedAt: new Date().toISOString(),
      mode: "guest",
      watchlist,
      watched,
      progress: progressEntries,
      preferences,
      downloads: downloadHistory,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "chinnuverse-guest-library.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-8 md:px-8 md:py-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <Link
            href="/profile"
            className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-warm-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Profile
          </Link>
          <h1 className="text-3xl font-bold text-warm-white">
            Account & Player Preferences
          </h1>
        </div>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {user && (
          <Card>
            <CardHeader>
              <CardTitle>Profile Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="settings-display-name"
                  className="block text-xs font-medium text-warm-white"
                >
                  Display name
                </label>
                <input
                  id="settings-display-name"
                  type="text"
                  maxLength={60}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="h-11 w-full rounded-xl border border-border-strong bg-midnight px-3.5 text-sm text-warm-white focus:border-cinema-red focus:outline-none"
                />
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="settings-avatar-url"
                  className="block text-xs font-medium text-warm-white"
                >
                  Avatar URL (optional HTTPS or brand preset)
                </label>
                <input
                  id="settings-avatar-url"
                  type="text"
                  value={avatarUrl}
                  onChange={(e) => setAvatarUrl(e.target.value)}
                  placeholder="https://... or /brand/icon-192.png"
                  className="h-11 w-full rounded-xl border border-border-strong bg-midnight px-3.5 text-sm text-warm-white focus:border-cinema-red focus:outline-none"
                />
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {AVATAR_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAvatarUrl(preset)}
                      className="rounded-full border border-border bg-midnight px-3 py-1 text-xs text-muted hover:text-warm-white cursor-pointer"
                    >
                      Use {preset.replace("/brand/", "")}
                    </button>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle>Playback Defaults</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="pref-quality"
                className="block text-xs font-medium text-warm-white"
              >
                Preferred Quality
              </label>
              <select
                id="pref-quality"
                value={preferredQuality}
                onChange={(e) => setPreferredQuality(e.target.value)}
                className="h-11 w-full rounded-xl border border-border-strong bg-midnight px-3 text-sm text-warm-white focus:border-cinema-red focus:outline-none"
              >
                <option value="auto">Auto (Best Available)</option>
                <option value="1080">1080p</option>
                <option value="720">720p</option>
                <option value="480">480p</option>
                <option value="360">360p</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="pref-speed"
                className="block text-xs font-medium text-warm-white"
              >
                Default Playback Speed
              </label>
              <select
                id="pref-speed"
                value={playbackSpeed}
                onChange={(e) => setPlaybackSpeed(Number(e.target.value))}
                className="h-11 w-full rounded-xl border border-border-strong bg-midnight px-3 text-sm text-warm-white focus:border-cinema-red focus:outline-none"
              >
                {[0.5, 0.75, 1, 1.25, 1.5, 2].map((spd) => (
                  <option key={spd} value={spd}>
                    {spd}x
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="pref-sub-lang"
                className="block text-xs font-medium text-warm-white"
              >
                Preferred Subtitle Language (optional)
              </label>
              <input
                id="pref-sub-lang"
                type="text"
                maxLength={48}
                value={subtitleLang}
                onChange={(e) => setSubtitleLang(e.target.value)}
                placeholder="e.g. English"
                className="h-11 w-full rounded-xl border border-border-strong bg-midnight px-3.5 text-sm text-warm-white focus:border-cinema-red focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="pref-sub-size"
                className="block text-xs font-medium text-warm-white"
              >
                Caption Font Size
              </label>
              <select
                id="pref-sub-size"
                value={fontSize}
                onChange={(e) => setFontSize(e.target.value as SubtitleFontSize)}
                className="h-11 w-full rounded-xl border border-border-strong bg-midnight px-3 text-sm text-warm-white focus:border-cinema-red focus:outline-none"
              >
                <option value="sm">Small</option>
                <option value="md">Medium</option>
                <option value="lg">Large</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="pref-sub-opacity"
                className="block text-xs font-medium text-warm-white"
              >
                Caption Background Opacity ({Math.round(bgOpacity * 100)}%)
              </label>
              <input
                id="pref-sub-opacity"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={bgOpacity}
                onChange={(e) => setBgOpacity(Number(e.target.value))}
                className="w-full accent-cinema-red"
              />
            </div>

            <label className="flex items-center gap-3 self-end rounded-xl border border-border bg-midnight px-4 py-3 cursor-pointer">
              <input
                type="checkbox"
                checked={autoplayNext}
                onChange={(e) => setAutoplayNext(e.target.checked)}
                className="h-4 w-4 accent-cinema-red"
              />
              <span className="text-xs font-medium text-warm-white">
                Autoplay Next Series Episode
              </span>
            </label>
          </CardContent>
        </Card>

        <div className="flex justify-end">
          <Button type="submit" variant="primary" size="lg" disabled={saving}>
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            {saving ? "Saving..." : "Save Settings"}
          </Button>
        </div>
      </form>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-gold" />
            Privacy & Library Controls
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-xs leading-relaxed text-muted">
            ChinnuVerse retains only your saved titles, timestamps, preferences, and sanitized download metadata. Signed media URLs are never persisted in Postgres.
          </p>

          <div className="flex flex-wrap gap-3">
            <Button variant="secondary" size="sm" onClick={handleExportData}>
              <Download className="h-3.5 w-3.5" />
              Export My Data (JSON)
            </Button>

            <Button
              variant="danger"
              size="sm"
              onClick={async () => {
                await clearLibraryScope("progress");
                toast({ title: "Playback history cleared", tone: "info" });
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Playback History
            </Button>

            <Button
              variant="danger"
              size="sm"
              onClick={async () => {
                await clearLibraryScope("downloads");
                toast({ title: "Download history cleared", tone: "info" });
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Download History
            </Button>
          </div>

          {!user && (
            <div className="flex items-center gap-2 pt-2 text-xs text-muted">
              <CheckCircle2 className="h-4 w-4 text-gold shrink-0" />
              <span>
                Want cloud backup across devices?{" "}
                <Link href="/auth/sign-in" className="text-gold hover:underline">
                  Sign in here
                </Link>
                .
              </span>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
