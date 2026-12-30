"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { assetUrl, type Product } from "@/lib/api";
import { money } from "@/lib/format";

/** mm:ss style countdown; days are folded into hours so a week reads 165:33:17. */
function remaining(endsAt?: string): string {
  if (!endsAt) return "";
  const end = Date.parse(endsAt);
  if (!Number.isFinite(end)) return "";
  const left = end - Date.now();
  if (left <= 0) return "";
  const total = Math.floor(left / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

function DealCard({ product, endsAt, seller }: { product: Product; endsAt?: string; seller: string }) {
  const [left, setLeft] = useState("");

  useEffect(() => {
    if (!endsAt) return;
    const tick = () => setLeft(remaining(endsAt));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [endsAt]);

  const image = assetUrl(product.images?.[0] || (product as { image?: string }).image || "") || "";
  const was = Number(product.compareAt || 0);
  const now = Number(product.price || 0);
  /* The saving, worked out from the two prices on the card rather than read from a
     stored number that can drift. Flash sale has always shown this; Special deal
     carried the same data and printed nothing. */
  const off = product.discount ?? (was && now && now < was ? Math.round((1 - now / was) * 100) : 0);

  return (
    <Link href={`/product/${product.slug || product.id}`} className="fxb-dv2">
      <span className="fxb-dv2-pic">
        {image ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img src={image} alt="" loading="lazy" />
        ) : null}
        {off ? <span className="fxb-dv2-off">{off}% off</span> : null}
        {endsAt ? (
          <span className="fxb-dv2-time">
            <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.6}>
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7.5V12l3.2 2" />
            </svg>
            {left || "--:--:--"}
          </span>
        ) : null}
      </span>

      <span className="fxb-dv2-name">{product.title}</span>
      <span className="fxb-dv2-seller">Sold by {seller}</span>

      <span className="fxb-dv2-bottom">
        <span className="fxb-dv2-price">
          {was ? <s>{money(was)}</s> : null}
          <b>{money(now)}</b>
        </span>
        <span className="fxb-dv2-btn">Add</span>
      </span>
    </Link>
  );
}

/**
 * The second discount template: picture with the clock in its top-right corner,
 * the name, who sells it, and the price beside the Add pill.
 *
 * It is the same section record as the bid-card template — the rule or the sale
 * supplies the products, the words come from the console. Only the drawing differs.
 */
export function DealCards({
  products,
  endsAt,
  sellerName,
}: {
  products: Product[];
  endsAt?: string;
  sellerName?: string;
}) {
  if (!products.length) return null;
  return (
    <div className="fxb-dv2-rail">
      {products.map((product) => (
        <DealCard key={product.id} product={product} endsAt={endsAt} seller={sellerName || "Ferixas"} />
      ))}
    </div>
  );
}
