"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { assetUrl, type Merchant } from "@/lib/api";

/**
 * The banner at the top of the store directory.
 *
 * One store per slide, full width, its own photograph behind it and its real
 * counts in the strip that crosses the bottom edge. Slides come from the ranked
 * list the page hands in - nothing here decides who is featured.
 *
 * The rail is a native horizontal scroller with scroll snapping, so a swipe is
 * the browser's own physics rather than a translation of ours, and the dots read
 * their position from the actual scroll offset.
 */
export function StoreBanner({ stores }: { stores: Merchant[] }) {
  const track = useRef<HTMLDivElement | null>(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const onScroll = () => {
      const width = el.clientWidth || 1;
      setActive(Math.round(el.scrollLeft / width));
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  if (!stores.length) return null;

  return (
    <div className="fxb-dir-band">
      <div className="fxb-dir-track" ref={track}>
        {stores.map((store, index) => {
          const cover = assetUrl(store.cover ?? null) || "";
          const logo = assetUrl(store.logo ?? null) || "";
          const rating = typeof store.rating === "number" && store.rating > 0 ? store.rating.toFixed(1) : "—";
          return (
            <Link key={store.slug} href={`/store/${store.slug}`} className="fxb-dir-slide">
              <span className="fxb-dir-clip">
                {cover ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img src={cover} alt="" />
                ) : null}
                <span className="fxb-dir-scrim" />
              </span>

              <span className="fxb-dir-tags">
                <span className="fxb-dir-tag">
                  <b>#{index + 1}</b> By stock
                </span>
              </span>

              <span className="fxb-dir-id">
                <span className="fxb-dir-av">
                  {logo ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img src={logo} alt="" />
                  ) : null}
                </span>
                <span className="fxb-dir-who">
                  <b>
                    {store.name}
                    {store.verified ? <i>✓</i> : null}
                  </b>
                  <i>@{store.slug}</i>
                </span>
                <span className="fxb-dir-visit">Visit</span>
              </span>

              <span className="fxb-dir-strip">
                <span>
                  <b>{store.productCount ?? 0}</b>
                  <span>Products</span>
                </span>
                <span>
                  <b>{store.followers ?? 0}</b>
                  <span>Followers</span>
                </span>
                <span>
                  <b>{rating}</b>
                  <span>Rating</span>
                </span>
              </span>
            </Link>
          );
        })}
      </div>

      {stores.length > 1 ? (
        <div className="fxb-dir-dots">
          {stores.map((store, index) => (
            <i key={store.slug} className={index === active ? "on" : ""} />
          ))}
        </div>
      ) : null}
    </div>
  );
}
