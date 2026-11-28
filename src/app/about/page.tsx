import { BRAND } from "@/lib/env.public";

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-[1320px] px-4 py-12 md:px-8 md:py-16">
      <div className="rounded-2xl border border-border bg-charcoal p-8 md:p-12 space-y-4">
        <span className="text-xs font-semibold uppercase tracking-wider text-gold">
          About {BRAND.name}
        </span>
        <h1 className="text-3xl font-bold text-warm-white md:text-4xl">
          {BRAND.tagline}
        </h1>
        <p className="max-w-2xl text-base leading-relaxed text-muted">
          {BRAND.productPromise}
        </p>
        <div className="pt-2 text-sm text-muted space-y-1">
          <p>
            Creator: <strong className="text-warm-white">{BRAND.creator}</strong>
          </p>
          <p>
            Telegram:{" "}
            <a
              href={BRAND.telegramUrl}
              target="_blank"
              rel="noreferrer"
              className="text-cinema-red hover:underline"
            >
              {BRAND.telegramHandle}
            </a>{" "}
            · Channel:{" "}
            <a
              href={BRAND.telegramChannelUrl}
              target="_blank"
              rel="noreferrer"
              className="text-cinema-red hover:underline"
            >
              {BRAND.telegramChannelHandle}
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}
