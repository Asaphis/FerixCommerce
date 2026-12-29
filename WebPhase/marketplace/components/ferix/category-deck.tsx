"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef } from "react";
import { assetUrl, type Category } from "@/lib/api";

/**
 * The departments as a sliding deck of overlapping cards.
 *
 * The same category records the grid used — image, name, count, and the order
 * the console sets — drawn so each card covers the one before it. The card at
 * the front lifts; the ones behind sit back.
 *
 * It is a plain horizontal scroller underneath, which is deliberate: momentum,
 * keyboard scrolling and a screen reader all still work, and with no JavaScript
 * the row is simply a row of cards you can swipe.
 *
 * Two rules make it behave:
 *
 * 1. The row rests where you leave it. It settles on the card nearest to where
 *    the finger stopped, so a drag to a position stays at that position.
 * 2. Nothing pops while the finger is down. The lifted card is only changed
 *    once the row has come to rest, so the cards glide instead of shuffling
 *    their lift mid-swipe.
 */
export function CategoryDeck({ categories }: { categories: Category[] }) {
  const deck = useRef<HTMLDivElement | null>(null);
  /** True while we are driving the scroll ourselves, so we do not re-settle it. */
  const programmatic = useRef(false);
  const settle = useRef<number | null>(null);
  /** The card the row is resting on. */
  const front = useRef(0);

  /**
   * How the row is shared out.
   *
   * The design is a hand of cards: each card covers the one before it, and the
   * card in front lifts. Bringing the last card to the left edge would need
   * 198px more travel than the row has, and that extra travel is what showed up
   * as blank page. So the row is not asked to do that. Its real travel is
   * divided evenly between the cards instead, and the card in front is whichever
   * share of it the row is resting on. Every card gets its turn, and the row
   * ends exactly where its last card ends.
   */
  const geometry = useCallback(() => {
    const node = deck.current;
    if (!node) return { count: 0, travel: 0, step: 1 };
    const count = node.querySelectorAll<HTMLElement>("[data-card]").length;
    const travel = Math.max(0, node.scrollWidth - node.clientWidth);
    const step = count > 1 ? travel / (count - 1) : 1;
    return { count, travel, step };
  }, []);

  const paint = useCallback((index: number) => {
    const node = deck.current;
    if (!node) return;
    front.current = index;
    Array.from(node.querySelectorAll<HTMLElement>("[data-card]")).forEach((card, position) => {
      card.classList.toggle("is-front", position === index);
      card.classList.toggle("is-back", position > index);
    });
    const prev = node.querySelector<HTMLButtonElement>("[data-prev]");
    const next = node.querySelector<HTMLButtonElement>("[data-next]");
    const last = geometry().count - 1;
    if (prev) prev.disabled = index <= 0;
    if (next) next.disabled = index >= last;
  }, [geometry]);

  const snapTo = useCallback(
    (index: number, smooth = true) => {
      const node = deck.current;
      if (!node) return;
      const { count, travel, step } = geometry();
      if (!count) return;
      const clamped = Math.max(0, Math.min(count - 1, index));
      programmatic.current = true;
      node.scrollTo({ left: Math.min(travel, clamped * step), behavior: smooth ? "smooth" : "auto" });
      // The lift changes here, once, so it glides with the row rather than
      // shuffling while the finger is still moving.
      paint(clamped);
      window.setTimeout(() => {
        programmatic.current = false;
      }, smooth ? 520 : 40);
    },
    [geometry, paint],
  );

  useEffect(() => {
    const node = deck.current;
    if (!node) return;
    const cards = Array.from(node.querySelectorAll<HTMLElement>("[data-card]"));
    cards.forEach((card) => {
      card.setAttribute("draggable", "false");
      card.addEventListener("dragstart", (event) => event.preventDefault());
    });

    let down = false;
    let startX = 0;
    let startLeft = 0;
    let moved = 0;
    let pointerId: number | null = null;

    /** A new gesture takes over from anything still settling. */
    const begin = () => {
      programmatic.current = false;
      if (settle.current) {
        window.clearTimeout(settle.current);
        settle.current = null;
      }
    };

    /**
     * The row rests where it was left.
     *
     * It settles on the card nearest to where the finger stopped, so a drag to a
     * position stays at that position. The lift is applied here, once, so the
     * cards glide into place instead of shuffling while the finger is moving.
     */
    const resolve = () => {
      const { count, step } = geometry();
      if (count < 2 || step <= 0) return;
      snapTo(Math.round(node.scrollLeft / step));
    };

    const onDown = (event: PointerEvent) => {
      begin();
      if (event.pointerType === "touch") return; // fingers already scroll
      down = true;
      moved = 0;
      startX = event.clientX;
      startLeft = node.scrollLeft;
      pointerId = event.pointerId;
      node.classList.add("is-dragging");
      try {
        node.setPointerCapture(pointerId);
      } catch {
        /* pointer capture is an optimisation, not a requirement */
      }
    };

    const onMove = (event: PointerEvent) => {
      if (!down || event.pointerId !== pointerId) return;
      const dx = event.clientX - startX;
      moved = Math.abs(dx);
      if (moved > 4) event.preventDefault();
      node.scrollLeft = startLeft - dx;
    };

    const onUp = (event: PointerEvent) => {
      if (!down || event.pointerId !== pointerId) return;
      down = false;
      node.classList.remove("is-dragging");
      try {
        if (pointerId !== null) node.releasePointerCapture(pointerId);
      } catch {
        /* already released */
      }
      if (moved < 6) {
        node.scrollLeft = startLeft; // a click, not a drag
        return;
      }
      resolve();
    };

    // A drag must not open the card it happened to end on.
    const onClick = (event: MouseEvent) => {
      if (moved > 6) {
        event.preventDefault();
        event.stopPropagation();
      }
    };

    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
      event.preventDefault();
      snapTo(front.current + (event.key === "ArrowRight" ? 1 : -1));
    };

    const onWheel = () => begin();

    /* When the row stops moving, move one card in the direction it was going.
       The lift is left alone until then, so nothing pops mid-swipe. */
    const onScroll = () => {
      if (programmatic.current) return;
      if (settle.current) window.clearTimeout(settle.current);
      settle.current = window.setTimeout(() => {
        const node = deck.current;
        if (!node || programmatic.current) return;
        resolve();
      }, 170);
    };

    node.addEventListener("pointerdown", onDown);
    node.addEventListener("pointermove", onMove);
    node.addEventListener("pointerup", onUp);
    node.addEventListener("pointercancel", onUp);
    node.addEventListener("click", onClick, true);
    node.addEventListener("keydown", onKey);
    node.addEventListener("wheel", onWheel, { passive: true });
    node.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", () => paint(front.current));

    node.classList.add("is-live");
    snapTo(0, false);
    paint(0);

    return () => {
      node.removeEventListener("pointerdown", onDown);
      node.removeEventListener("pointermove", onMove);
      node.removeEventListener("pointerup", onUp);
      node.removeEventListener("pointercancel", onUp);
      node.removeEventListener("click", onClick, true);
      node.removeEventListener("keydown", onKey);
      node.removeEventListener("wheel", onWheel);
      node.removeEventListener("scroll", onScroll);
    };
  }, [geometry, paint, snapTo]);

  if (!categories.length) return null;

  return (
    <div className="fxb-deckwrap">
      <div className="fxb-deck" ref={deck} tabIndex={0} aria-label="Departments, slideable">
        {categories.map((category) => {
          const image = assetUrl(category.image);
          return (
            <Link
              key={category.slug}
              href={`/category/${category.slug}`}
              className="fxb-cat"
              data-card=""
            >
              {image ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={image} alt="" loading="lazy" />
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
      <div className="fxb-deck-arrows" aria-hidden="false">
        <button type="button" data-prev aria-label="Previous departments" onClick={() => snapTo(front.current - 1)}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <button type="button" data-next aria-label="Next departments" onClick={() => snapTo(front.current + 1)}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
            <path d="M9 5l7 7-7 7" />
          </svg>
        </button>
      </div>
    </div>
  );
}
