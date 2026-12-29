"use client";

import Link from "next/link";
import { useState } from "react";
import { toggleFollowAction } from "@/lib/actions";
import { compact } from "@/lib/format";

/**
 * Follow and the way into the catalogue.
 *
 * Follow is the real action — the same server action the shop already uses, so
 * the record changes and the count comes back with it. Messaging does not exist
 * yet, so the second button goes where a shopper can actually act: their
 * products on the marketplace.
 */
export function StoreFollow({
  slug,
  followers,
  initialFollowing,
}: {
  slug: string;
  followers: number;
  initialFollowing: boolean;
}) {
  const [following, setFollowing] = useState(initialFollowing);
  const [count, setCount] = useState(followers);
  const [loading, setLoading] = useState(false);

  async function submit(formData: FormData) {
    setLoading(true);
    const next = !following;
    setFollowing(next);
    setCount((current) => Math.max(0, current + (next ? 1 : -1)));
    try {
      await toggleFollowAction(formData);
    } catch {
      setFollowing(!next);
      setCount((current) => Math.max(0, current + (next ? -1 : 1)));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fxb-store-acts">
      <form action={submit}>
        <input type="hidden" name="slug" value={slug} />
        <input type="hidden" name="follow" value={String(!following)} />
        <button type="submit" className={`fxb-store-follow${following ? " on" : ""}`} disabled={loading}>
          {following ? `Following${count ? ` · ${compact(count)}` : ""}` : "Follow"}
        </button>
      </form>
      <Link href={`/browse?store=${encodeURIComponent(slug)}`} className="fxb-store-shop">
        Shop products
      </Link>
    </div>
  );
}
