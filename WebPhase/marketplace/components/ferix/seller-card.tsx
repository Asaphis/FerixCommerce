"use client";

import Link from "next/link";
import { useState } from "react";
import { assetUrl, type Merchant } from "@/lib/api";
import { toggleFollowAction } from "@/lib/actions";

/**
 * A store, as it appears in the homepage rail: cover strip, avatar breaking over
 * it, name with its verified mark, then Follow.
 *
 * Follow submits the storefront's own follow action — the same one the store
 * page uses — so the record changes for real. The card body is a link and the
 * button sits in a form beside it: a button inside a link swallows the click and
 * neither of them works.
 */
export function SellerCard({ store }: { store: Merchant }) {
  const [following, setFollowing] = useState(false);
  const [busy, setBusy] = useState(false);

  const logo = assetUrl(store.logo) || "";
  const initial = (store.name || "?").trim().charAt(0).toUpperCase();
  const banner = "#1b1b1b";

  async function submit(formData: FormData) {
    setBusy(true);
    const next = !following;
    setFollowing(next);
    try {
      await toggleFollowAction(formData);
    } catch {
      setFollowing(!next);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fxb-storecard">
      <Link href={`/store/${store.slug}`} className="fxb-storecard-body">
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
          {store.verified ? "Verified" : "Store"}
          {store.productCount ? ` · ${store.productCount} items` : ""}
        </span>
      </Link>

      <form action={submit} className="fxb-storecard-form">
        <input type="hidden" name="slug" value={store.slug} />
        <input type="hidden" name="follow" value={String(!following)} />
        <button type="submit" className={`fxb-storecard-follow${following ? " on" : ""}`} disabled={busy}>
          {following ? "✓ Followed" : "+ Follow"}
        </button>
      </form>
    </div>
  );
}
