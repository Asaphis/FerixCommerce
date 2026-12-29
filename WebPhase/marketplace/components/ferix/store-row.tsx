"use client";

import Link from "next/link";
import { useState } from "react";
import { assetUrl, type Merchant } from "@/lib/api";
import { toggleFollowAction } from "@/lib/actions";

/**
 * One store in the directory list.
 *
 * The row carries what a buyer needs before they commit to opening a store: what
 * it sells, where it is, how long it has traded, how much stock there is, how
 * many people follow it, and whether anyone has rated it. Everything here is a
 * stored field - a store with no reviews says so rather than showing a score it
 * has not earned.
 *
 * The name is the link; Follow sits beside it in its own form so the two do not
 * fight over the same tap.
 */
export function StoreRow({ store }: { store: Merchant }) {
  const [following, setFollowing] = useState(false);
  const [count, setCount] = useState(Number(store.followers) || 0);
  const [busy, setBusy] = useState(false);

  const logo = assetUrl(store.logo ?? null) || "";
  const initial = (store.name || "?").trim().charAt(0).toUpperCase();
  const rating = typeof store.rating === "number" && store.rating > 0 ? store.rating.toFixed(1) : null;
  const reviews = Number(store.reviewCount) || 0;

  async function submit(formData: FormData) {
    setBusy(true);
    const next = !following;
    setFollowing(next);
    setCount((c) => Math.max(0, c + (next ? 1 : -1)));
    try {
      await toggleFollowAction(formData);
    } catch {
      setFollowing(!next);
      setCount((c) => Math.max(0, c + (next ? -1 : 1)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="fxb-dir-row">
      <Link href={`/store/${store.slug}`} className="fxb-dir-logo">
        {logo ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img src={logo} alt="" loading="lazy" />
        ) : (
          initial
        )}
      </Link>

      <span className="fxb-dir-main">
        <Link href={`/store/${store.slug}`} className="fxb-dir-name">
          <span>{store.name}</span>
          {store.verified ? <i>✓</i> : null}
        </Link>
        <span className="fxb-dir-handle">@{store.slug}</span>
        {store.tagline ? <span className="fxb-dir-desc">{store.tagline}</span> : null}
        <span className="fxb-dir-meta">
          {store.location ? <span className="st">{store.location}</span> : null}
          {store.since ? <span className="st">Since {store.since}</span> : null}
          <span className="st">
            <b>{store.productCount ?? 0}</b> products
          </span>
          <span className="st">
            <b>{count}</b> followers
          </span>
          <span className="st">{rating ? `★ ${rating} (${reviews})` : "No rating yet"}</span>
        </span>
      </span>

      <form action={submit} className="fxb-dir-side">
        <input type="hidden" name="slug" value={store.slug} />
        <input type="hidden" name="follow" value={String(!following)} />
        <button type="submit" className={`fxb-dir-follow${following ? " on" : ""}`} disabled={busy}>
          {following ? "Following" : "Follow"}
        </button>
      </form>
    </li>
  );
}
