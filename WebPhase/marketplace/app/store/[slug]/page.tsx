import Link from "next/link";
import { notFound } from "next/navigation";
import { ApiError, assetUrl, checkFollowing, getStore, type Product } from "@/lib/api";
import { readCredentials } from "@/lib/session";
import { compact } from "@/lib/format";
import { money } from "@/lib/format";
import { StoreFollow } from "@/components/ferix/store-follow";
import { DealCards } from "@/components/ferix/deal-cards";
import { BoardSections } from "@/components/ferix/board";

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
  /* A product appears in one band only, strongest claim first: a reduction beats a
     pin, a pin beats a ranking. Without this a small store repeats the same three
     products in three different card shapes, which reads as padding. */
  const onSale = data.onSale ?? [];
  const saleIds = new Set(onSale.map((p) => p.id));
  const picks = (data.picks ?? []).filter((p) => !saleIds.has(p.id));
  const claimed = new Set([...saleIds, ...picks.map((p) => p.id)]);
  const bestSellers = (data.bestSellers ?? []).filter((p) => !claimed.has(p.id));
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


  /* Every band is a stored section type the homepage already draws. The products
     are handed to it as a placement, so the renderer decides the layout. */
  const endsAt =
    (onSale[0] as { promotion?: { endsAt?: string } })?.promotion?.endsAt ?? undefined;
  const shown = new Set<string>();
  const sectionsOut: Record<string, unknown>[] = [];
  const placements: Record<string, Product[]> = {};
  const add = (id: string, config: Record<string, unknown>, items: Product[]) => {
    const fresh = items.filter((p) => !shown.has(p.id));
    if (!fresh.length) return;
    fresh.forEach((p) => shown.add(p.id));
    placements[id] = fresh;
    sectionsOut.push({ id, type: "product_carousel", visible: true, position: sectionsOut.length + 1, ...config });
  };

  add(
    "sec_store_flash",
    {
      presentation: "flash_sale",
      title: "Flash sale",
      eyebrow: "Limited time only",
      endsAt,
      showCountdown: Boolean(endsAt),
      href: `/browse?store=${encodeURIComponent(store.slug)}&sort=discount`,
    },
    onSale,
  );
  add(
    "sec_store_picks",
    {
      title: "Store picks",
      eyebrow: "Curated",
      // "add" is what makes the card carry its Add to cart button - the same
      // switch the Ferixas picks section sets on the front page.
      layout: "add",
      href: `/browse?store=${encodeURIComponent(store.slug)}`,
    },
    picks,
  );
  // The catalogue is not a band: it lists everything the store sells, including
  // what the bands above already showed.
  placements["sec_store_all"] = products;
  sectionsOut.push({
    id: "sec_store_all",
    type: "product_carousel",
    visible: true,
    position: sectionsOut.length + 1,
    title: "Products",
    eyebrow: `${products.length} in this store`,
    layout: "add",
    href: `/browse?store=${encodeURIComponent(store.slug)}`,
  });

  const boardHome = {
    placements,
    featured: [],
    trending: [],
    newArrivals: [],
    under100: [],
    official: [],
    categories: [],
    collections: [],
    brands: [],
    stores: [],
  };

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

      {/* The homepage's product sections, dropped in whole. Nothing is rebuilt
          here: BoardSections draws each band with the same block the front page
          uses, so a campaign band is the campaign band wherever it appears. */}
      <BoardSections
        sections={sectionsOut as never}
        home={boardHome as never}
        adverts={[]}
        saved={[]}
      />

      {products.length ? null : (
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
