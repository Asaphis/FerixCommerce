"use client";

import Link from "next/link";
import { useState } from "react";
import { assetUrl, type Merchant } from "@/lib/api";

/**
 * A store, drawn the way we agreed: a cover band in the store's own colour, the
 * avatar breaking over its bottom edge, the name with its verified mark, and the
 * Follow pill that turns grey once it is followed.
 *
 * Follow is real — it posts to the seller follow endpoint and keeps the count
 * that comes back. If nobody is signed in the request fails and the button stays
 * as it was, rather than pretending.
 */
export function SellerCard({ store }: { store: Merchant }) {
  const [following, setFollowing] = useState(false);
  const [followers, setFollowers] = useState<number>(store.followers ?? 0);
  const [busy, setBusy] = useState(false);

  const logo = assetUrl(store.logo) || "";
  const brand = (store.brand ?? {}) as { brandCard?: string; brandColor?: string };
  const banner = brand.brandCard || brand.brandColor || "#1b1b1b";
  const initial = (store.name || "?").trim().charAt(0).toUpperCase();

  async function follow(event: React.MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (following || busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/sellers/${encodeURIComponent(store.id)}/follow`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
      });
      if (!res.ok) return;
      const data = (await res.json()) as { following?: boolean; follower_count?: number };
      if (data.following) {
        setFollowing(true);
        if (typeof data.follower_count === "number") setFollowers(data.follower_count);
      }
    } catch {
      /* left as it was */
    } finally {
      setBusy(false);
    }
  }

  return (
    <Link href={`/store/${store.slug}`} className="fxb-storecard">
      <span className="fxb-storecard-cover" style={{ background: banner }}>
        {logo ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img src={logo} alt="" loading="lazy" />
        ) : null}
      </span>
      <span className="fxb-storecard-av" style={{ background: banner }}>
        {logo ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img src={logo} alt="" loading="lazy" />
        ) : (
          initial
        )}
      </span>
      <span className="fxb-storecard-name">
        <b>{store.name}</b>
        {store.verified ? <i>✓</i> : null}
      </span>
      <span className="fxb-storecard-meta">
        {store.location ? <span>{store.location}</span> : null}
        {followers ? <span>{followers} loves</span> : null}
      </span>
      <button
        type="button"
        className={`fxb-storecard-follow${following ? " on" : ""}`}
        onClick={follow}
        disabled={busy}
      >
        {following ? "✓ Followed" : "+ Follow"}
      </button>
    </Link>
  );
}
