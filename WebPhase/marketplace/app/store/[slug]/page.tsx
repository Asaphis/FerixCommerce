import Link from "next/link";
import { notFound } from "next/navigation";
import { ApiError, assetUrl, checkFollowing, getStore, type Product } from "@/lib/api";
import { readCredentials } from "@/lib/session";
import { compact } from "@/lib/format";
import { money } from "@/lib/format";
import { StoreFollow } from "@/components/ferix/store-follow";
import { DealCards } from "@/components/ferix/deal-cards";
import { BoardSections } from "@/components/ferix/board";
import { RecommendationBand, ResultsBand } from "@/components/ferix/explore-bands";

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


  /* The bands are the ones the rest of the shop already draws - nothing is
     rebuilt here. The front page's four product sections run through
     BoardSections; Explore's two bands come from the shared components, so this
     page cannot drift from either. */
  const sales = data.sales ?? [];
  const flashSale = sales.find((sale) => sale.id.endsWith("_flash")) ?? sales[0];
  const dealSale = sales.find((sale) => sale.id.endsWith("_deal")) ?? sales[1];
  const newest = [...products].reverse();

  const base = `/browse?store=${encodeURIComponent(store.slug)}`;
  const sectionsOut: Record<string, unknown>[] = [];
  const placements: Record<string, Product[]> = {};
  const push = (id: string, config: Record<string, unknown>, items: Product[]) => {
    if (!items.length) return;
    placements[id] = items;
    sectionsOut.push({ id, type: "product_carousel", visible: true, position: sectionsOut.length + 1, ...config });
  };

  if (flashSale) {
    push(
      "sec_store_flash",
      {
        presentation: "flash_sale",
        title: "Flash sale",
        eyebrow: "Limited time only",
        endsAt: flashSale.endsAt ?? undefined,
        showCountdown: Boolean(flashSale.endsAt),
        href: base,
      },
      flashSale.products,
    );
  }
  /* On a seller's own page this is their selection, not the platform's, so it
     carries the store's name rather than the marketplace's. */
  push(
    "sec_store_picks",
    { title: "Seller picks", eyebrow: "Chosen by this store", layout: "add", href: base },
    picks,
  );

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

      {/* Explore's band order, without the banner: the row band comes before the
          deal band, exactly as it does there. */}
      <RecommendationBand
        label="For you"
        title="Recommendation"
        href={base}
        products={bestSellers.length ? bestSellers : newest.slice(0, 6)}
      />

      {dealSale ? (
        <BoardSections
          sections={
            [
              {
                id: "sec_store_deal",
                type: "product_carousel",
                visible: true,
                position: 1,
                presentation: "deal_cards",
                title: "Special deal",
                eyebrow: "This week",
                href: base,
              },
            ] as never
          }
          home={
            {
              ...boardHome,
              placements: { sec_store_deal: dealSale.products },
            } as never
          }
          adverts={[]}
          saved={[]}
        />
      ) : null}
      <ResultsBand
        label={`${products.length} in this store`}
        title="All products"
        products={products}
        empty={<p className="fxb-store-empty">This store has not published a product yet.</p>}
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
