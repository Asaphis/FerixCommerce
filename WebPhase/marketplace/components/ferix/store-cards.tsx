import Link from "next/link";
import { assetUrl, type Product } from "@/lib/api";
import { money } from "@/lib/format";

/**
 * The cards that belong to the store bands.
 *
 * Each band on a store page answers a different question, so each one draws a
 * different card. Four bands showing the same tile read as four copies of the
 * catalogue; these keep the bands distinct at a glance.
 */

/** Store picks: an editorial card. The seller chose it, so it gets the picture. */
export function PickCard({ product }: { product: Product }) {
  const image = assetUrl(product.images?.[0] || (product as { image?: string }).image || "") || "";
  return (
    <Link href={`/product/${product.slug || product.id}`} className="fxb-pickcard">
      {image ? (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img src={image} alt="" loading="lazy" />
      ) : null}
      <span className="fxb-pickcard-scrim" />
      <span className="fxb-pickcard-flag">Seller pick</span>
      <span className="fxb-pickcard-cap">
        <b>{product.title}</b>
        <span>{money(Number(product.price || 0))}</span>
      </span>
    </Link>
  );
}

/** Best sellers: a ranked row. The position is the point, so it leads the row. */
export function RankRow({ product, rank, sold }: { product: Product; rank: number; sold?: number }) {
  const image = assetUrl(product.images?.[0] || (product as { image?: string }).image || "") || "";
  return (
    <Link href={`/product/${product.slug || product.id}`} className="fxb-rankrow">
      <span className={`fxb-rankrow-rank${rank <= 3 ? " top" : ""}`}>{rank}</span>
      <span className="fxb-rankrow-thumb">
        {image ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img src={image} alt="" loading="lazy" />
        ) : null}
      </span>
      <span className="fxb-rankrow-info">
        <b className="fxb-rankrow-nm">{product.title}</b>
        <span className="fxb-rankrow-mt">
          {sold ? `${sold} sold` : "No orders yet"}
          {product.compareAt ? " · reduced" : ""}
        </span>
      </span>
      <span className="fxb-rankrow-pr">{money(Number(product.price || 0))}</span>
    </Link>
  );
}
