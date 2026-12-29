"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Clock, Zap } from "lucide-react";
import { ProductCard, type ProductCardDisplay } from "@/components/ferix/cards";
import { assetUrl, type Product } from "@/lib/api";
import { money } from "@/lib/format";
import { contrastInk, isSafeBackground, safeBackgroundStyle, safeColor } from "@/components/shared/colors";
import { DEFAULT_ACCENT } from "@/lib/theme";

/**
 * A Flash Sale band.
 *
 * A timed campaign looks different from an ordinary product row: it carries its
 * own words, a countdown to its own end, and a colour scheme an operator sets in
 * the CMS. Everything here comes from the section, so two campaigns on the same
 * page can look nothing alike.
 *
 * The countdown renders as dashes on the server and starts ticking in the
 * browser, so the first paint never disagrees with the real clock.
 */

function safeBackground(value: unknown, fallback: string): string {
  const text = String(value ?? "").trim();
  return isSafeBackground(text) ? text : fallback;
}

function splitRemaining(endsAt: string) {
  const end = Date.parse(endsAt);
  if (Number.isNaN(end)) return null;
  const ms = end - Date.now();
  if (ms <= 0) return null;
  const total = Math.floor(ms / 1000);
  return {
    days: Math.floor(total / 86400),
    hours: Math.floor((total % 86400) / 3600),
    minutes: Math.floor((total % 3600) / 60),
    seconds: total % 60,
  };
}

function pad(value: number) {
  return String(value).padStart(2, "0");
}


function FlashSaleCard({
  product,
  endsAt,
  seller,
  ring,
}: {
  product: Product;
  endsAt?: string;
  seller: { name: string; logo?: string; initial: string };
  ring: string;
}) {
  const [left, setLeft] = useState<string>("");

  useEffect(() => {
    if (!endsAt) return;
    const tick = () => {
      const r = splitRemaining(endsAt);
      setLeft(r ? `${pad(r.hours + r.days * 24)}:${pad(r.minutes)}:${pad(r.seconds)}` : "");
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [endsAt]);

  const image = assetUrl(product.images?.[0] || (product as any).image || "");
  const was = Number(product.compareAt || 0);
  const now = Number(product.price || 0);
  const off = product.discount ?? (was && now ? Math.round((1 - now / was) * 100) : 0);

  return (
    <div className="fxb-fc">
      <div className="fxb-fc-pic">
        {image ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img src={image || ""} alt="" loading="lazy" />
        ) : null}
        {endsAt ? (
          <span className="fxb-fc-time">
            <Clock width={9} height={9} strokeWidth={2.6} />
            {left || "--:--:--"}
          </span>
        ) : null}
        {off ? (
          <span className="fxb-fc-off" style={{ boxShadow: `0 0 0 6px ${ring}` }}>
            {off}% <em>off</em>
          </span>
        ) : null}
      </div>

      <div className="fxb-fc-row">
        <span className="fxb-fc-who">
          <span className="fxb-fc-av">
            {seller.logo ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img src={assetUrl(seller.logo) || ""} alt="" />
            ) : (
              seller.initial
            )}
          </span>
          <span className="fxb-fc-name">{product.title}</span>
        </span>
        <span className="fxb-fc-prices">
          {was ? <s>{money(was)}</s> : null}
          <b>{money(now)}</b>
        </span>
        <button className="fxb-fc-add" type="button">Add</button>
      </div>
    </div>
  );
}

export function FlashSaleBand({
  title,
  eyebrow,
  subtitle,
  endsAt,
  countdownLabel,
  showCountdown = true,
  showDiscountBadges = true,
  showSubtitle = false,
  showViewAll = true,
  href = "/browse?sort=discount",
  backgroundColor,
  accentColor,
  textColor,
  timerBackgroundColor,
  timerTextColor,
  products,
  savedIds,
  display,
  layout = "grid",
  ctaLabel = "See all",
  sellerName,
  sellerLogo,
}: {
  title: string;
  eyebrow?: string;
  subtitle?: string;
  endsAt?: string;
  countdownLabel?: string;
  showCountdown?: boolean;
  showDiscountBadges?: boolean;
  showSubtitle?: boolean;
  showViewAll?: boolean;
  href?: string;
  backgroundColor?: string;
  accentColor?: string;
  textColor?: string;
  timerBackgroundColor?: string;
  timerTextColor?: string;
  products: Product[];
  savedIds: string[];
  display?: ProductCardDisplay;
  layout?: string;
  ctaLabel?: string;
  sellerName?: string;
  sellerLogo?: string;
}) {
  const [remaining, setRemaining] = useState<ReturnType<typeof splitRemaining>>(null);

  useEffect(() => {
    if (!endsAt) return;
    const tick = () => setRemaining(splitRemaining(endsAt));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [endsAt]);

  if (!products.length) return null;

  const background = safeBackground(backgroundColor, "#1b1b1b");
  const accent = safeColor(accentColor, DEFAULT_ACCENT);
  const ink = safeColor(textColor, "#ffffff");
  const timerBackground = safeBackground(timerBackgroundColor, "#000000");
  const timerInk = safeColor(timerTextColor, "#ffffff");
  const units: [string, number][] = remaining
    ? [["Days", remaining.days], ["Hours", remaining.hours], ["Mins", remaining.minutes], ["Secs", remaining.seconds]]
    : [["Days", 0], ["Hours", 0], ["Mins", 0], ["Secs", 0]];

  const railLayout = ["horizontal", "rail", "carousel"].includes(String(layout).trim().toLowerCase());
  // No seller accounts yet, so the shop itself stands as the uploader. Same
  // record a seller would fill in later: name, logo, initial.
  const seller = {
    name: sellerName || "Ferixas",
    logo: sellerLogo || "/media/demo/ferixas-logo-900x900.jpg",
    initial: (sellerName || "Ferixas").trim().charAt(0).toUpperCase(),
  };

  return (
    <section className="py-5 sm:py-7" style={{ ...safeBackgroundStyle(background), color: ink }}>
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            {eyebrow ? (
              <span className="mb-1 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[11px] font-semibold uppercase tracking-[0.16em]" style={{ backgroundColor: accent, color: contrastInk(accent) }}>
                <Zap width={11} height={11} /> {eyebrow}
              </span>
            ) : null}
            <h2 className="font-display text-[20px] font-bold leading-tight sm:text-[26px]">{title}</h2>
            {subtitle && showSubtitle ? (
              <p className="mt-1 max-w-[60ch] text-[12.5px] leading-relaxed opacity-80">{subtitle}</p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {showViewAll !== false ? (
              <Link href={href} className="inline-flex items-center gap-1 rounded-[2px] border px-3 py-2 text-[12px] font-semibold transition-opacity hover:opacity-80" style={{ borderColor: accent, color: ink }}>
                {ctaLabel} <ArrowRight width={14} height={14} />
              </Link>
            ) : null}
          </div>
        </div>

        <div className="fxb-fc-rail">
          {products.map((product) => (
            <FlashSaleCard
              key={product.id}
              product={showDiscountBadges === false ? { ...product, discount: 0 } : product}
              endsAt={endsAt}
              seller={seller}
              ring={background}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
