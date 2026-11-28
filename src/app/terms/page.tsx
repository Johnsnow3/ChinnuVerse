import Link from "next/link";
import { BRAND } from "@/lib/env.public";

export default function TermsPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-12 md:px-8 md:py-16">
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold">
          Platform Usage
        </p>
        <h1 className="text-3xl font-bold text-warm-white md:text-4xl">
          Terms of Service
        </h1>
        <p className="text-sm text-muted">
          Guidelines governing discovery, authorized playback, downloads, and account conduct on {BRAND.name}.
        </p>
      </div>

      <div className="space-y-5 rounded-2xl border border-border bg-charcoal p-6 md:p-8 text-sm leading-relaxed text-muted">
        <section className="space-y-1.5">
          <h2 className="text-base font-semibold text-warm-white">
            1. Authorized Media & Rights Compliance
          </h2>
          <p>
            {BRAND.name} serves as a unified catalog and player interface over configured upstream providers. Playback and download options are displayed exclusively for unlocked, non-forbidden variants exposed by those sources and subject to site administrator policies.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="text-base font-semibold text-warm-white">
            2. No Circumvention or Abuse
          </h2>
          <p>
            Users must not attempt to bypass quality locks, DRM protections, server-side authorization checks, or API rate limits. Automated scraping or privilege escalation attempts are logged and may result in account suspension.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="text-base font-semibold text-warm-white">
            3. Service Availability
          </h2>
          <p>
            Upstream media catalog availability, subtitle tracks, and stream qualities depend on external providers and may change without prior notice. Administrators may toggle platform maintenance or download policies as needed.
          </p>
        </section>

        <p className="pt-2 text-xs text-muted-2">
          Questions? Review our{" "}
          <Link href="/privacy" className="text-gold hover:underline">
            Privacy Policy
          </Link>{" "}
          or reach out via{" "}
          <Link href="/contact" className="text-gold hover:underline">
            Contact
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
