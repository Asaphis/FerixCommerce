"use client";

import Link from "next/link";
import { useState } from "react";
import { assetUrl, type Merchant } from "@/lib/api";
import { toggleFollowAction } from "@/lib/actions";

/**
 * A store, as it appears in the homepage rail.
 *
 * The shape is the reference card, measured rather than approximated: 168 x 117,
 * a 1.44:1 picture block with the name and tagline laid over it and a capsule bar
 * along the bottom holding the follower figure and Follow. The same card the
 * directory features, so a store looks like itself wherever it turns up.
 *
 * The cover falls back to a gradient, never to a stock photograph, and the figure
 * is the real relationship count - a store nobody follows reads 0 until somebody
 * does, which is the truth and also the only way to watch the number work.
 *
 * The card body is a link and the button sits outside it in a form: a button
 * nested in a link swallows the click and neither of them fires.
 */
export function SellerCard({ store }: { store: Merchant }) {
  const [following, setFollowing] = useState(false);
  const [count, setCount] = useState(Number(store.followers) || 0);
  const [busy, setBusy] = useState(false);

  const cover = assetUrl(store.cover ?? null) || "";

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
    <div className="fxb-storecard">
      <Link href={`/store/${store.slug}`} className="fxb-storecard-body">
        {cover ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img className="fxb-storecard-img" src={cover} alt="" loading="lazy" />
        ) : (
          <span className="fxb-storecard-fallback" />
        )}
        <span className="fxb-storecard-scrim" />
        <span className="fxb-storecard-head">
          <b>
            <span>{store.name}</span>
            {store.verified ? <i>✓</i> : null}
          </b>
          {store.tagline ? <em>{store.tagline}</em> : null}
        </span>
      </Link>

      <div className="fxb-storecard-bar">
        <span className="fxb-storecard-fig">
          <em>Followers</em>
          <b>{count.toLocaleString("en-US")}</b>
        </span>
        <form action={submit} className="fxb-storecard-form">
          <input type="hidden" name="slug" value={store.slug} />
          <input type="hidden" name="follow" value={String(!following)} />
          <button type="submit" className={`fxb-storecard-follow${following ? " on" : ""}`} disabled={busy}>
            {following ? "Following" : "+ Follow"}
          </button>
        </form>
      </div>
    </div>
  );
}
