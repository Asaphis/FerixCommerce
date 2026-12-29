"use client";

import Link from "next/link";
import { assetUrl, type Category } from "@/lib/api";

/**
 * The departments as a row of cards you swipe.
 *
 * This is deliberately the simplest thing that can work: a horizontal scroller
 * of equal cards with a gap between them, and CSS scroll snapping. There is no
 * overlap, no "front card", and no script settling the row, because each of
 * those needed a calculation and every calculation was a place to be wrong.
 *
 * With no overlap:
 * - every card can be reached, including the first and the last;
 * - one swipe moves one card, because the browser snaps to the next card start;
 * - the row ends exactly where the last card ends - no filler, no blank page;
 * - the same code drives the brand rail, so both rows behave identically.
 *
 * The only script left is the pair of arrow buttons, which is a convenience
 * and not required: without it the row is still a row you can swipe.
 */
export function CategoryDeck({ categories }: { categories: Category[] }) {
  if (!categories.length) return null;

  const step = (node: HTMLDivElement, direction: 1 | -1) => {
    const card = node.querySelector<HTMLElement>("[data-card]");
    const stride = card ? card.offsetWidth + (parseFloat(getComputedStyle(node).columnGap) || 0) : 180;
    node.scrollBy({ left: stride * direction, behavior: "smooth" });
  };

  return (
    <div className="fxb-deckwrap">
      <div className="fxb-deck" tabIndex={0} aria-label="Departments, swipe sideways">
        {categories.map((category) => {
          const image = assetUrl(category.image);
          return (
            <Link
              key={category.slug}
              href={`/category/${category.slug}`}
              className="fxb-cat"
              data-card=""
              draggable={false}
            >
              {image ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={image} alt="" loading="lazy" draggable={false} />
              ) : null}
              <span className="fxb-cat-scrim" />
              <span className="fxb-cat-body">
                <b>
                  {category.count ?? 0} item{category.count === 1 ? "" : "s"}
                </b>
                <strong>{category.name}</strong>
                {category.blurb ? <small>{category.blurb}</small> : null}
                <em>Shop department</em>
              </span>
            </Link>
          );
        })}
      </div>
      <div className="fxb-deck-arrows">
        <button
          type="button"
          data-prev
          aria-label="Previous departments"
          onClick={(event) => {
            const row = event.currentTarget.closest(".fxb-deckwrap")?.querySelector<HTMLDivElement>(".fxb-deck");
            if (row) step(row, -1);
          }}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <button
          type="button"
          data-next
          aria-label="Next departments"
          onClick={(event) => {
            const row = event.currentTarget.closest(".fxb-deckwrap")?.querySelector<HTMLDivElement>(".fxb-deck");
            if (row) step(row, 1);
          }}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
            <path d="M9 5l7 7-7 7" />
          </svg>
        </button>
      </div>
    </div>
  );
}
