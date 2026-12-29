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
 * snap points, keyboard scrolling and a screen reader all still work, and with
 * no JavaScript the row is simply a row of cards you can swipe.
 */
export function CategoryDeck({ categories }: { categories: Category[] }) {
  const deck = useRef<HTMLDivElement | null>(null);
  /** Spacer that lets the last card travel to the front. */
  const tail = useRef<HTMLSpanElement | null>(null);
  /** True while we are driving the scroll ourselves, so we do not re-settle it. */
  const programmatic = useRef(false);
  const settle = useRef<number | null>(null);

  /** The front card is the one whose left edge is nearest the start of the row. */
  const frontIndex = useCallback(() => {
    const node = deck.current;
    if (!node) return 0;
    const cards = Array.from(node.querySelectorAll<HTMLElement>("[data-card]"));
    const pad = parseFloat(getComputedStyle(node).paddingLeft) || 0;
    const edge = node.getBoundingClientRect().left + pad;
    // Hard against either end, the answer is decided: it is the first or the
    // last card. Left to the nearest-edge rule, the end of the row leaves no
    // card near the left edge and the wrong one ends up in front.
    let best = 0;
    let bestGap = Number.POSITIVE_INFINITY;
    cards.forEach((card, index) => {
      const gap = Math.abs(card.getBoundingClientRect().left - edge);
      if (gap < bestGap - 0.5) {
        bestGap = gap;
        best = index;
      }
    });
    return best;
  }, []);

  const paint = useCallback(() => {
    const node = deck.current;
    if (!node) return;
    const front = frontIndex();
    Array.from(node.querySelectorAll<HTMLElement>("[data-card]")).forEach((card, index) => {
      card.classList.toggle("is-front", index === front);
      card.classList.toggle("is-back", index > front);
    });
    const prev = node.querySelector<HTMLButtonElement>("[data-prev]");
    const next = node.querySelector<HTMLButtonElement>("[data-next]");
    const end = node.scrollWidth - node.clientWidth;
    if (prev) prev.disabled = node.scrollLeft <= 2;
    if (next) next.disabled = node.scrollLeft >= end - 2;
  }, [frontIndex]);

  /** Room after the last card so it can sit at the front like every other card. */
  const sizeTail = useCallback(() => {
    const node = deck.current;
    const spacer = tail.current;
    if (!node || !spacer) return;
    const cards = Array.from(node.querySelectorAll<HTMLElement>("[data-card]"));
    const last = cards[cards.length - 1];
    if (!last) return;
    const style = getComputedStyle(node);
    const padLeft = parseFloat(style.paddingLeft) || 0;
    const padRight = parseFloat(style.paddingRight) || 0;
    const room = node.clientWidth - last.offsetWidth - padLeft - padRight;
    spacer.style.width = `${Math.max(0, room)}px`;
  }, []);

  /** Distance from one card to the next, which is what a step actually is. */
  const pitch = useCallback(() => {
    const node = deck.current;
    if (!node) return 1;
    const cards = Array.from(node.querySelectorAll<HTMLElement>("[data-card]"));
    if (cards.length < 2) return 1;
    return Math.max(1, cards[1].offsetLeft - cards[0].offsetLeft);
  }, []);

  const snapTo = useCallback(
    (index: number, smooth = true) => {
      const node = deck.current;
      if (!node) return;
      const cards = Array.from(node.querySelectorAll<HTMLElement>("[data-card]"));
      const card = cards[Math.max(0, Math.min(cards.length - 1, index))];
      if (!card) return;
      const pad = parseFloat(getComputedStyle(node).paddingLeft) || 0;
      programmatic.current = true;
      node.scrollTo({ left: card.offsetLeft - pad, behavior: smooth ? "smooth" : "auto" });
      window.setTimeout(() => {
        programmatic.current = false;
      }, smooth ? 520 : 40);
    },
    [],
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

    const onDown = (event: PointerEvent) => {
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
      const pad = parseFloat(getComputedStyle(node).paddingLeft) || 0;
      snapTo(Math.round((node.scrollLeft + pad) / pitch()));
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
      snapTo(frontIndex() + (event.key === "ArrowRight" ? 1 : -1));
    };

    /* When the row stops moving, walk it to the nearest card. Doing this in code
       rather than with CSS snap means a flick lands one card on, not three. */
    const onScroll = () => {
      paint();
      if (programmatic.current) return;
      if (settle.current) window.clearTimeout(settle.current);
      settle.current = window.setTimeout(() => {
        const node = deck.current;
        if (!node || programmatic.current) return;
        if (node.scrollLeft <= 2) return;  // already at the first card
        const step = pitch();
        const pad = parseFloat(getComputedStyle(node).paddingLeft) || 0;
        snapTo(Math.round((node.scrollLeft + pad) / step));
      }, 140);
    };

    node.addEventListener("pointerdown", onDown);
    node.addEventListener("pointermove", onMove);
    node.addEventListener("pointerup", onUp);
    node.addEventListener("pointercancel", onUp);
    node.addEventListener("click", onClick, true);
    node.addEventListener("keydown", onKey);
    node.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", () => {
      sizeTail();
      paint();
    });

    node.classList.add("is-live");
    sizeTail();
    snapTo(0, false);
    paint();

    return () => {
      node.removeEventListener("pointerdown", onDown);
      node.removeEventListener("pointermove", onMove);
      node.removeEventListener("pointerup", onUp);
      node.removeEventListener("pointercancel", onUp);
      node.removeEventListener("click", onClick, true);
      node.removeEventListener("keydown", onKey);
      node.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", paint);
    };
  }, [frontIndex, paint, pitch, snapTo]);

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
        {/* Without a tail the row runs out of travel before the last cards can
            come forward, so a swipe jumps the final card and skips the one before
            it. The tail is sized so every card reaches the front in turn. */}
        <span className="fxb-deck-tail" aria-hidden="true" ref={tail} />
      </div>
      <div className="fxb-deck-arrows" aria-hidden="false">
        <button type="button" data-prev aria-label="Previous departments" onClick={() => snapTo(frontIndex() - 1)}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <button type="button" data-next aria-label="Next departments" onClick={() => snapTo(frontIndex() + 1)}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
            <path d="M9 5l7 7-7 7" />
          </svg>
        </button>
      </div>
    </div>
  );
}
