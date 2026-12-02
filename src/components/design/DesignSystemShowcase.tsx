"use client";

import React, { useState } from "react";
import { Play, Download, Bookmark, Info, Send, Sparkles } from "lucide-react";
import { ChinnuVerseLogo } from "@/components/brand/ChinnuVerseLogo";
import { ChinnuVerseLoader } from "@/components/brand/ChinnuVerseLoader";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { HeroSkeleton, MovieRailSkeleton } from "@/components/ui/Skeleton";
import { EmptyState, ErrorState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/ToastProvider";
import { GenreChip } from "@/components/cinema/GenreChip";
import { MovieRail } from "@/components/cinema/MovieRail";
import { triggerTelegramJoinModal } from "@/components/layout/TelegramJoinModal";
import type { MovieCard } from "@/types/media";

const SAMPLE_GENRES = ["All", "Action", "Drama", "Sci-Fi", "Thriller", "Crime", "Romance", "Anime"];

export function DesignSystemShowcase({
  fixtureItems,
}: {
  fixtureItems: MovieCard[];
}) {
  const { toast } = useToast();
  const [selectedGenre, setSelectedGenre] = useState("All");
  const [loadingPreview, setLoadingPreview] = useState(false);

  const filteredItems =
    selectedGenre === "All"
      ? fixtureItems
      : fixtureItems.filter((item) =>
          item.genres.some((g) => g.toLowerCase().includes(selectedGenre.toLowerCase()))
        );

  return (
    <div className="mx-auto max-w-[1400px] space-y-14 px-4 py-10 md:px-8 md:py-14">
      {/* Header */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="red">M2 Design System</Badge>
          <Badge variant="gold">Authoritative Brand Tokens</Badge>
          <Badge variant="outline">Reelipse-Inspired Layout</Badge>
        </div>
        <h1 className="text-3xl font-bold text-warm-white md:text-5xl">
          ChinnuVerse Design System & Shell
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-muted md:text-base">
          Reusable components, brand lockups, responsive poster cards, horizontal rails, skeletons, toast feedback, and state screens grounded in{" "}
          <code className="text-warm-white">CHINNUVERSE_BRAND_GUIDELINES.md</code>.
        </p>
        <div className="flex flex-wrap gap-3 pt-1">
          <Button
            variant="primary"
            onClick={() => triggerTelegramJoinModal()}
          >
            <Send className="h-4 w-4" />
            Preview Telegram Join Banner
          </Button>
          <Button
            variant="secondary"
            onClick={() =>
              toast({
                title: "Added to Watchlist",
                description: "Synced locally — cloud sync arrives in M8.",
                tone: "success",
              })
            }
          >
            <Sparkles className="h-4 w-4 text-gold" />
            Trigger Success Toast
          </Button>
          <Button
            variant="outline"
            onClick={() => setLoadingPreview((v) => !v)}
          >
            {loadingPreview ? "Show Loaded Rail" : "Preview Rail Skeleton"}
          </Button>
        </div>
      </section>

      {/* Logos & Loader */}
      <section className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Brand Lockups & Typography</CardTitle>
            <CardDescription>
              Space Grotesk display headings with Inter UI typography on Midnight & Charcoal
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="rounded-xl border border-border bg-midnight p-5">
              <ChinnuVerseLogo variant="full" size="lg" />
            </div>
            <div className="flex flex-wrap items-center gap-6 rounded-xl border border-border bg-midnight p-5">
              <ChinnuVerseLogo variant="navbar" size="md" />
              <ChinnuVerseLogo variant="mark" size="md" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Storyboard Loader</CardTitle>
            <CardDescription>
              Lightweight SVG/CSS filmstrip-to-play spinner respecting prefers-reduced-motion
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="rounded-xl border border-border bg-midnight p-4">
              <ChinnuVerseLoader />
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Buttons, Badges, Chips */}
      <section className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>CTA Buttons & Controls</CardTitle>
            <CardDescription>
              Cinema Red primary CTAs, Charcoal secondary controls, and accessible icon buttons
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-3">
            <Button variant="primary">
              <Play className="h-4 w-4 fill-current" />
              Watch Now
            </Button>
            <Button variant="secondary">
              <Download className="h-4 w-4" />
              Download
            </Button>
            <Button variant="outline">
              <Bookmark className="h-4 w-4" />
              Watchlist
            </Button>
            <Button variant="ghost">
              <Info className="h-4 w-4" />
              Details
            </Button>
            <Button variant="gold" size="sm">
              8.8 IMDb
            </Button>
            <Button variant="primary" loading size="sm">
              Resolving
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Badges & Filter Chips</CardTitle>
            <CardDescription>
              Neutral quality tags, sparing Cinema Red status highlights, and interactive chips
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Badge variant="neutral">HD</Badge>
              <Badge variant="red">1080p</Badge>
              <Badge variant="neutral">720p</Badge>
              <Badge variant="red">NEW</Badge>
              <Badge variant="gold">TRENDING</Badge>
              <Badge variant="neutral">SERIES</Badge>
              <Badge variant="neutral">MOVIE</Badge>
              <Badge variant="success">206 RANGE READY</Badge>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              {SAMPLE_GENRES.map((genre) => (
                <GenreChip
                  key={genre}
                  label={genre}
                  active={selectedGenre === genre}
                  onClick={() => setSelectedGenre(genre)}
                />
              ))}
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Poster Rail using real sanitized M0 fixture titles */}
      <MovieRail
        title="Fixture Preview Rail"
        subtitle="Rendered from sanitized M0 MovieBox fixtures — click bookmark buttons to test Watchlist & Toast state"
        items={filteredItems}
        seeAllHref="/discover"
        ranked
        loading={loadingPreview}
      />

      {/* Responsive 5/3/2 Grid Preview */}
      {filteredItems.length === 0 ? (
        <EmptyState
          title={`No fixture items match "${selectedGenre}"`}
          description="Clear the genre filter above to inspect all verified M0 fixture cards."
          actionLabel="Reset Filter"
          onAction={() => setSelectedGenre("All")}
        />
      ) : (
        <MovieRail
          title="Responsive Catalog Grid (5 / 3 / 2)"
          subtitle="Desktop 5-column, Tablet 3-column, Mobile 2-column density"
          items={filteredItems}
          layout="grid"
        />
      )}

      {/* Skeleton, Empty & Error States */}
      <section className="space-y-6">
        <h2 className="text-2xl font-semibold text-warm-white">
          Loading, Empty & Error States
        </h2>
        <HeroSkeleton />
        <MovieRailSkeleton count={5} />
        <div className="grid gap-6 md:grid-cols-2">
          <EmptyState
            title="Your watchlist is empty"
            description="Save movies or TV shows while browsing so you can jump back in anytime."
            actionHref="/discover"
            actionLabel="Explore Movies & Series"
          />
          <ErrorState
            title="Primary provider timed out"
            description="JSMovieBox fallback can be retried cleanly without exposing internal error details."
            onRetry={() =>
              toast({
                title: "Retrying request",
                description: "Simulated retry dispatched cleanly.",
                tone: "info",
              })
            }
          />
        </div>
      </section>
    </div>
  );
}
