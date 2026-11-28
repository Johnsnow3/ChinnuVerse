import Link from "next/link";
import { BRAND } from "@/lib/env.public";

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-12 md:px-8 md:py-16">
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold">
          Legal & Data Protection
        </p>
        <h1 className="text-3xl font-bold text-warm-white md:text-4xl">
          Privacy Policy
        </h1>
        <p className="text-sm text-muted">
          How {BRAND.name} handles session authentication, personal library sync, and history retention.
        </p>
      </div>

      <div className="space-y-5 rounded-2xl border border-border bg-charcoal p-6 md:p-8 text-sm leading-relaxed text-muted">
        <section className="space-y-1.5">
          <h2 className="text-base font-semibold text-warm-white">
            1. Guest Local Storage vs. Signed-In Sync
          </h2>
          <p>
            When browsing as a guest, watchlists, watched history, recent searches, playback preferences, and resume positions remain strictly in your browser&apos;s local storage. When you sign in, ChinnuVerse merges your local records into your private Supabase account.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="text-base font-semibold text-warm-white">
            2. Row-Level Security & Strict Isolation
          </h2>
          <p>
            Every personal database table (`profiles`, `watchlist_items`, `watched_items`, `playback_progress`, `user_preferences`, and `download_history`) enforces Postgres Row-Level Security scoped to your authenticated user ID. Other users and anonymous visitors cannot read or modify your personal records.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="text-base font-semibold text-warm-white">
            3. Zero Signed URL Persistence
          </h2>
          <p>
            Signed upstream video streams, subtitle tokens, and download delivery links are never written to Postgres history, public caches, or application audit logs.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="text-base font-semibold text-warm-white">
            4. Your Export & Deletion Controls
          </h2>
          <p>
            You can export your full library as JSON or clear your playback, watchlist, watched, or download history at any time from{" "}
            <Link href="/profile/settings" className="text-gold hover:underline">
              Account & Player Preferences
            </Link>
            .
          </p>
        </section>
      </div>
    </div>
  );
}
