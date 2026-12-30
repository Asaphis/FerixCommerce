import Link from "next/link";
import { BoardListRow, BoardProductCard } from "@/components/ferix/board";
import type { Product } from "@/lib/api";

/**
 * The two bands Explore draws, lifted out of the page so the same code can run
 * anywhere else that needs them.
 *
 * Nothing here is new: the markup, the classes and the behaviour are exactly what
 * Explore rendered inline. Explore now imports these, so there is one copy and the
 * two pages cannot drift.
 */

/** Recommendation: a fixed-height box that scrolls inside, so the page stays short. */
export function RecommendationBand({
  label = "For you",
  title = "Recommendation",
  href,
  products,
  linkLabel,
}: {
  label?: string;
  title?: string;
  href?: string;
  products: Product[];
  linkLabel?: string;
}) {
  if (!products.length) return null;
  return (
    <>
      <div className="fxb-sec-head">
        <div>
          <span className="fxb-lbl">{label}</span>
          <h2>{title}</h2>
        </div>
        {href ? (
          <Link href={href} className="fxb-more">
            {linkLabel || "See all"}
          </Link>
        ) : null}
      </div>
      <div className="fxb-scrollbox">
        {products.map((product) => (
          <BoardListRow key={`row-${product.id ?? product.slug}`} product={product} />
        ))}
      </div>
    </>
  );
}

/** All products: the catalogue grid, cards without the add button. */
export function ResultsBand({
  label,
  title = "All products",
  href,
  products,
  aside,
  empty,
  showAdd = false,
}: {
  label?: string;
  title?: string;
  href?: string;
  products: Product[];
  aside?: React.ReactNode;
  empty?: React.ReactNode;
  /** The wide Add bar. The card shape is the same either way. */
  showAdd?: boolean;
}) {
  return (
    <>
      <div className="fxb-sec-head">
        <div>
          {label ? <span className="fxb-lbl">{label}</span> : null}
          <h2>{title}</h2>
        </div>
        {aside}
        {!aside && href ? (
          <Link href={href} className="fxb-more">
            See all
          </Link>
        ) : null}
      </div>

      {products.length ? (
        <div className="fxb-grid">
          {products.map((product) => (
            <BoardProductCard key={product.id ?? product.slug} product={product} showAdd={showAdd} />
          ))}
        </div>
      ) : (
        empty ?? null
      )}
    </>
  );
}
