"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

/**
 * The homepage hero, as a carousel.
 *
 * The markup and the classes are the ones the band already had, so nothing about
 * it looks different. What changed is that it advances: each picture holds for the
 * duration set in the console (7 seconds when none is set), the tab being hidden
 * pauses it, a reader who asked for reduced motion gets a still frame, and the
 * dots are buttons instead of decoration.
 *
 * It lives here, in its own client component, rather than in board.tsx: the board
 * is rendered on the server, and one band needing a clock is not a reason to turn
 * the whole front page into a client component.
 */
export function HeroCarousel({
  slides,
  bannerUrl,
  kind,
  eyebrow,
  lead,
  tail,
  subtitle,
  ctaLabel,
  ctaHref,
  secondLabel,
  secondHref,
  fontSize,
}: {
  slides: { src?: string; duration?: number }[];
  bannerUrl?: string | null;
  kind?: string | null;
  eyebrow: string;
  lead: string;
  tail: string;
  subtitle: string;
  ctaLabel: string;
  ctaHref: string;
  secondLabel: string;
  secondHref: string;
  fontSize: number | string;
}) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (index > slides.length - 1) setIndex(0);
  }, [slides.length, index]);

  useEffect(() => {
    if (slides.length < 2 || paused) return;
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const wanted = Number(slides[index]?.duration);
    const hold = wanted > 0 ? wanted : 7000;
    const timer = window.setTimeout(() => setIndex((i) => (i + 1) % slides.length), hold);
    return () => window.clearTimeout(timer);
  }, [index, paused, slides]);

  useEffect(() => {
    const onVisibility = () => setPaused(document.hidden);
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  const active = slides[index]?.src || slides[0]?.src;
  const art = String(active || bannerUrl || "");
  const artIsVideo = String(kind ?? "") === "video" || /\.(mp4|webm|mov|m4v)(?:$|\?)/i.test(art);

  return (
    <section className="fxb-hero">
      {art ? (
        <div className="fxb-hero-art">
          {artIsVideo ? (
            <video src={art} autoPlay muted loop playsInline preload="metadata" aria-hidden="true" />
          ) : (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img src={art} alt="" />
          )}
        </div>
      ) : null}
      <div className="fxb-hero-fade" />
      <div className="fxb-hero-in">
        {eyebrow ? <span className="fxb-lbl">{eyebrow}</span> : null}
        <h1 style={{ fontSize }}>
          {lead}
          {tail ? (
            <>
              <br />
              <em>{tail}</em>
            </>
          ) : null}
        </h1>
        {subtitle ? <p>{subtitle}</p> : null}
        <div className="fxb-cta">
          {ctaLabel ? (
            <Link href={ctaHref} className="fxb-btn">
              {ctaLabel}
            </Link>
          ) : null}
          {secondLabel ? (
            <Link href={secondHref} className="fxb-btn fxb-ghost">
              {secondLabel}
            </Link>
          ) : null}
        </div>
        {slides.length > 1 ? (
          <div className="fxb-dots" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
            {slides.map((_, dot) => (
              <i
                key={dot}
                role="button"
                tabIndex={0}
                aria-label={`Show banner ${dot + 1}`}
                className={dot === index ? "fxb-on" : undefined}
                style={{ cursor: "pointer" }}
                onClick={() => setIndex(dot)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") setIndex(dot);
                }}
              />
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}
