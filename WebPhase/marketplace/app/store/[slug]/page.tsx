import Link from "next/link";
import { notFound } from "next/navigation";
import { ApiError, assetUrl, checkFollowing, getCataloguePage, getStore, type Product } from "@/lib/api";
import { readCredentials } from "@/lib/session";
import { compact } from "@/lib/format";
import { money } from "@/lib/format";
import { StoreFollow } from "@/components/ferix/store-follow";
import { DealCards } from "@/components/ferix/deal-cards";
import { BoardSections, BoardFeatureBanner } from "@/components/ferix/board";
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

  /* The template is a stored document, not this file. One order for every seller,
     each band naming the source that fills it, so the seller's own catalogue
     decides what appears and a band with nothing in it is simply not drawn.
     Managing this is not managing a seller's profile: it is the one arrangement
     every profile follows. */
  const template = await getCataloguePage("marketplace_store").catch(() => null);
  const templateSections = (template?.sections ?? [])
    .filter((section) => section && section.visible !== false)
    .sort((a, b) => (Number(a.position) || 0) - (Number(b.position) || 0));

  // A section asks for products by naming a source; the store's own buckets answer.
  const storePool = (section: Record<string, unknown>): Product[] => {
    const source = String(section.source ?? "").toLowerCase();
    if (source === "on_sale") {
      const named = String(section.saleId ?? "");
      if (named) {
        const sale = sales.find((item) => item.id === named);
        if (sale) return sale.products;
      }
      return onSale.length ? onSale : (flashSale?.products ?? []);
    }
    if (source === "assigned") return picks;
    if (source === "best_sellers" || source === "best") return bestSellers.length ? bestSellers : newest.slice(0, 6);
    if (source === "newest_arrivals" || source === "new_arrivals" || source === "new") return newest;
    return products;
  };

  const sectionsOut: Record<string, unknown>[] = [];
  const placements: Record<string, Product[]> = {};
  for (const section of templateSections as unknown as Record<string, unknown>[]) {
    const id = String(section.id ?? "");
    const items = storePool(section);
    if (!items.length) continue;              // nothing to show, no gap
    placements[id] = items;
    sectionsOut.push({ ...section, visible: true });
  }
  const rowSection = templateSections.find(
    (section) => String((section as Record<string, unknown>).presentation ?? "") === "rows",
  ) as unknown as Record<string, unknown> | undefined;
  const catalogueSection = templateSections.find(
    (section) => String(section.type) === "product_grid" && (section as Record<string, unknown>).perPage !== undefined,
  ) as unknown as Record<string, unknown> | undefined;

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

  const bandNodes = (templateSections as unknown as Record<string, unknown>[]).map((section) => {
    const id = String(section.id ?? "");
    const items = placements[id] ?? [];
    if (!items.length) return null;
    const presentation = String(section.presentation ?? "");
    if (presentation === "rows") {
      return (
        <RecommendationBand
          key={id}
          label={String(section.eyebrow ?? section.kicker ?? "") || undefined}
          title={String(section.title ?? "Recommendation")}
          href={base}
          linkLabel={String(section.ctaLabel ?? "") || undefined}
          products={items}
        />
      );
    }
    if (id === String(catalogueSection?.id ?? "") && catalogueSection) {
      return (
        <ResultsBand
          key={id}
          label={`${products.length} in this store`}
          title={String(catalogueSection.title ?? "All products")}
          products={products}
          showAdd={catalogueSection.showAdd === true || String(catalogueSection.layout ?? "") === "add"}
          empty={<p className="fxb-store-empty">This store has not published a product yet.</p>}
        />
      );
    }
    return (
      <BoardSections
        key={id}
        sections={[{ ...section, position: 1, visible: true }] as never}
        home={{ ...boardHome, placements: { [id]: items } } as never}
        adverts={[]}
        saved={[]}
      />
    );
  }).filter(Boolean);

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

      {/* Every band comes from the profile template, in the template's order,
          drawn by the block that draws it everywhere else: a campaign band is the
          campaign band, a deal card is the deal card, a standard card is the
          standard card. Nothing is rebuilt for this page, and a band the seller
          has nothing for is simply not drawn. */}
      {bandNodes}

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
