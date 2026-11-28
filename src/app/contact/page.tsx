import { BRAND } from "@/lib/env.public";

export default function ContactPage() {
  return (
    <div className="mx-auto max-w-[1320px] px-4 py-12 md:px-8 md:py-16">
      <div className="rounded-2xl border border-border bg-charcoal p-8 md:p-12 space-y-4">
        <span className="text-xs font-semibold uppercase tracking-wider text-gold">
          Contact
        </span>
        <h1 className="text-3xl font-bold text-warm-white md:text-4xl">
          Reach {BRAND.creator}
        </h1>
        <p className="max-w-xl text-base text-muted">
          For feedback, API notices, or community updates, connect directly on Telegram.
        </p>
        <div className="flex flex-wrap gap-3 pt-2">
          <a
            href={BRAND.telegramUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-10 items-center rounded-full bg-cinema-red px-5 text-sm font-medium text-warm-white hover:bg-cinema-red-hover"
          >
            Message {BRAND.telegramHandle}
          </a>
          <a
            href={BRAND.telegramChannelUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-10 items-center rounded-full border border-border-strong bg-midnight px-5 text-sm font-medium text-warm-white hover:border-warm-white/40"
          >
            Join {BRAND.telegramChannelHandle}
          </a>
        </div>
      </div>
    </div>
  );
}
