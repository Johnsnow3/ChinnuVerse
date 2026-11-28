import Link from "next/link";
import { BRAND } from "@/lib/env.public";

const FAQS = [
  {
    q: "How does ChinnuVerse resolve movies and TV series?",
    a: "ChinnuVerse fetches metadata server-side through a normalized dual-provider adapter combining MovieBox (primary) and JSMovieBox (automatic fallback) with bounded timeouts, TTL caching, and circuit breaking.",
  },
  {
    q: "Why do some titles show 480p and 720p while others include 1080p or omit a quality?",
    a: "ChinnuVerse inspects live stream and download variants returned by the provider for each specific title or episode and never fabricates missing resolutions or bitrates.",
  },
  {
    q: "How do subtitles work on the dedicated video player?",
    a: "Provider .srt subtitle tracks are converted cleanly on the server to WebVTT via /api/subtitles/vtt with UTF-8 BOM stripping and timing offset support, keeping all allowlist and SSRF checks intact.",
  },
  {
    q: "Why are some TV series episodes skipped or marked unavailable?",
    a: "Series episode lists follow the provider's verified allEp availability list. When an episode lacks playable media resources upstream, ChinnuVerse disables broken playback rather than showing a false stream.",
  },
  {
    q: "How do authorized downloads work, and why do large files open in the browser download manager?",
    a: "Downloads are only enabled for unlocked, non-forbidden variants explicitly exposed by the provider. Transfers up to 250 MB stream in-page with live progress and cancel support; larger files hand off directly to your browser/OS download manager so large videos do not exhaust browser memory.",
  },
  {
    q: "Do I need an account to save my watchlist or continue watching?",
    a: "No. Guest visitors can maintain local watchlists, watched status, and playback resume positions automatically. Creating an account syncs and merges your local library into Supabase Postgres across devices.",
  },
] as const;

export default function FaqPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-12 md:px-8 md:py-16">
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold">
          Help Center
        </p>
        <h1 className="text-3xl font-bold text-warm-white md:text-4xl">
          Frequently Asked Questions
        </h1>
        <p className="text-sm text-muted">
          Answers about playback quality, subtitles, downloads, and account sync on {BRAND.name}.
        </p>
      </div>

      <div className="space-y-4">
        {FAQS.map((item) => (
          <section
            key={item.q}
            className="rounded-2xl border border-border bg-charcoal p-6 space-y-2"
          >
            <h2 className="text-base font-semibold text-warm-white">{item.q}</h2>
            <p className="text-sm leading-relaxed text-muted">{item.a}</p>
          </section>
        ))}
      </div>

      <div className="rounded-2xl border border-border bg-charcoal/70 p-6 flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-muted">
          Still need help or want community updates?
        </p>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/contact"
            className="inline-flex h-10 items-center rounded-full bg-cinema-red px-5 text-sm font-medium text-warm-white hover:bg-cinema-red-hover"
          >
            Contact Support
          </Link>
          <Link
            href="/discover"
            className="inline-flex h-10 items-center rounded-full border border-border-strong bg-midnight px-5 text-sm font-medium text-warm-white hover:border-warm-white/40"
          >
            Browse Catalog
          </Link>
        </div>
      </div>
    </div>
  );
}
