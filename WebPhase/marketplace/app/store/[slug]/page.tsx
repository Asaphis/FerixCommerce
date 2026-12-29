import Link from "next/link";
import { notFound } from "next/navigation";
import { ApiError, assetUrl, checkFollowing, getStore } from "@/lib/api";
import { readCredentials } from "@/lib/session";
import { compact } from "@/lib/format";
import { money } from "@/lib/format";
import { StoreFollow } from "@/components/ferix/store-follow";

/**
 * The store page.
 *
 * Its shape is taken from the "Seller" screen: identity on the left with the
 * name beside the avatar, three real figures, the shop's own words, then the
 * catalogue. Everything here is read from the merchant record and their
 * products — no invented counts, and no level, because levels are not something
 * this marketplace awards: a store is either verified or it is not.
 */
export default async function StorePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  let data;
  try {
    data = await getStore(slug);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }

  const { store, about, products, categories, stats } = data;
  const credentials = await readCredentials();
  const following = credentials.session
    ? await checkFollowing(store.slug, credentials).then((r) => r.following).catch(() => false)
    : false;

  const record = store as unknown as { logo?: string | null; cover?: string | null };
  const logo = assetUrl(record.logo ?? null);
  const cover = assetUrl(record.cover ?? null);
  const initial = (store.name || "?").trim().charAt(0).toUpperCase();
  const brand = store.brand;

  const productCount = stats?.products ?? products.length;
  const followers = stats?.followers ?? 0;
  const rating = stats?.rating ?? null;

  return (
    <main className="fxb-root">
      <div className="fxb-store">

      <div className="fxb-store-bar">
        <Link href="/stores" className="fxb-store-back" aria-label="All stores">‹</Link>
        <b>Seller</b>
        <span className="fxb-store-dots">⋮</span>
      </div>

      {cover ? (
        <div className="fxb-store-cover">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={cover} alt="" />
        </div>
      ) : null}

      <div className="fxb-store-id">
        <span className="fxb-store-av" style={{ background: (brand as { card?: string })?.card || "#1b1b1b" }}>
          {logo ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img src={logo} alt="" />
          ) : (
            initial
          )}
        </span>
        <span className="fxb-store-nm">
          <h1>
            {store.name}
            {store.verified ? <i aria-label="Verified">✓</i> : null}
          </h1>
          <span className="fxb-store-handle">@{store.slug}</span>
        </span>
      </div>

      <div className="fxb-store-figrow">
        <div className="fxb-store-figs">
          <div><b>{productCount}</b><span>Products</span></div>
          <div><b>{followers ? compact(followers) : "0"}</b><span>Loves</span></div>
          <div><b>{rating ? Number(rating).toFixed(1) : "—"}</b><span>Rating</span></div>
        </div>
        {store.verified ? <span className="fxb-store-verified">Verified</span> : null}
      </div>

      {about || store.tagline ? (
        <p className="fxb-store-desc">{about || store.tagline}</p>
      ) : null}

      <StoreFollow slug={store.slug} followers={followers} initialFollowing={following} />

      <div className="fxb-store-facts">
        {store.location ? <span>{store.location}</span> : null}
        {store.since ? <span>Selling since {store.since}</span> : null}
        {categories?.length ? <span>{categories.length} categories</span> : null}
      </div>

      <div className="fxb-store-head">
        <b>Products</b>
        <span>{productCount} in this store</span>
      </div>

      {products.length ? (
        <div className="fxb-store-grid">
          {products.map((product) => {
            const image = assetUrl(product.images?.[0] || (product as { image?: string }).image || "") || "";
            const was = Number(product.compareAt || 0);
            const now = Number(product.price || 0);
            const off = product.discount ?? (was && now ? Math.round((1 - now / was) * 100) : 0);
            const stars = (product as { rating?: number; reviewCount?: number }).rating;
            const reviews = (product as { reviewCount?: number }).reviewCount ?? 0;
            return (
              <Link key={product.id} href={`/product/${product.slug || product.id}`} className="fxb-store-card">
                <span className="p">
                  {image ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img src={image} alt="" loading="lazy" />
                  ) : null}
                  {off ? <span className="off">−{off}%</span> : null}
                </span>
                <span className="b">
                  <span className="n">{product.title}</span>
                  <span className="pr">
                    <b>{money(now)}</b>
                    {was ? <s>{money(was)}</s> : null}
                  </span>
                  <span className="rt">
                    {reviews ? `★ ${Number(stars || 0).toFixed(1)} · ${reviews} reviews` : "No reviews yet"}
                  </span>
                </span>
              </Link>
            );
          })}
        </div>
      ) : (
        <p className="fxb-store-empty">This store has not published a product yet.</p>
      )}

      {productCount > products.length ? (
        <Link href={`/browse?store=${encodeURIComponent(store.slug)}`} className="fxb-store-more">
          See all {productCount} products
        </Link>
      ) : null}

      </div>
    </main>
  );
}
