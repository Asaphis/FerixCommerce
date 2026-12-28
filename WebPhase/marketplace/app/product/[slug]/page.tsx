import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ArrowRight, Check, Heart, MapPin, RotateCcw, Truck } from "lucide-react";
import { getCataloguePage, getProduct, ApiError } from "@/lib/api";
import { savedIds } from "@/lib/data";
import { toggleWishlistAction } from "@/lib/actions";
import { AddToCartButton, AddToCartForm } from "@/components/ferix/add-to-cart";
import { ReviewForm } from "@/components/ferix/forms";
import { RatingBars, ReviewList } from "@/components/ferix/cards";
import { BoardProductCard } from "@/components/ferix/board";
import { ProductGallery } from "@/components/ferix/product-gallery";
import { HorizontalRail, SetSwiper } from "@/components/ferix/set-swiper";
import { Eyebrow, Pill, Price, SectionHead, Stars, StockNote } from "@/components/ferix/marks";
import { isSectionOn } from "@/components/ferix/render-sections";
import { compact, dateShort, money } from "@/lib/format";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  try {
    const { product, merchant } = await getProduct(slug);
    return {
      title: `${product.title} — ${merchant.name}`,
      description: product.description.slice(0, 150),
    };
  } catch {
    return { title: "Product not found" };
  }
}

export default async function ProductPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams?: Promise<{ documentId?: string; sectionId?: string }> }) {
  const { slug } = await params;
  const query: { documentId?: string; sectionId?: string } = searchParams ? await searchParams : {};
  const sectionContext = { documentId: query.documentId, sectionId: query.sectionId };
  let detail;
  try {
    detail = await getProduct(slug, sectionContext);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }
  const { product, merchant, reviews, related, shipping, returns } = detail;
  const [saved, cmsPage] = await Promise.all([
    savedIds(),
    getCataloguePage("marketplace_product").catch(() => ({ page: null, sections: [], placements: {} })),
  ]);
  const sectionVisible = (type: string) => Boolean(cmsPage.page && cmsPage.sections.some((section) => section.type === type && isSectionOn(section.visible, true)));
  const sectionPosition = (type: string) => Number(cmsPage.sections.find((section) => section.type === type && isSectionOn(section.visible, true))?.position ?? 0);
  const relatedSection = cmsPage.sections.find(
    (section) => section.type === "product_carousel"
      && (section.source === "related" || section.id === "sec_related")
      && isSectionOn(section.visible, true),
  );
  const relatedLimit = Number(relatedSection?.limit) || 0;
  const relatedProducts = relatedLimit > 0 ? related.slice(0, relatedLimit) : related;
  const relatedAcross = Math.min(4, Math.max(1, Math.round(Number(relatedSection?.across) || 2)));
  const isSaved = saved.includes(product.id);
  const maxQuantity = Math.max(1, Math.min(product.availableQuantity ?? (product.stockStatus === "out_of_stock" ? 0 : 10), 10));

  return (
    <div className="fxb-root mx-auto flex max-w-[1440px] flex-col px-3 py-5 sm:px-4 sm:py-8 lg:px-12">
      <nav className="no-scrollbar flex flex-nowrap items-center gap-2 overflow-x-auto font-mono text-[10.5px] uppercase tracking-[0.16em] text-ink-soft">
        <Link href="/" className="transition-colors hover:text-ember">
          Home
        </Link>
        <span className="text-ink-soft/50">/</span>
        <Link href={`/category/${product.category}`} className="capitalize transition-colors hover:text-ember">
          {product.category}
        </Link>
        <span className="text-ink-soft/50">/</span>
        <span className="text-ink">{product.title}</span>
      </nav>

      <div className={`mt-4 grid grid-cols-1 items-start gap-6 sm:mt-6 sm:gap-8 ${sectionVisible("product_gallery") && sectionVisible("buy_box") ? "lg:grid-cols-[1.05fr_0.95fr]" : "lg:grid-cols-1"}`}>
        {sectionVisible("product_gallery") ? (
          <div style={{ order: sectionPosition("product_gallery") }}>
            <ProductGallery slug={product.slug} title={product.title} images={product.images} />
          </div>
        ) : null}

        {sectionVisible("buy_box") ? <div className="fxb-card" style={{ order: sectionPosition("buy_box"), gap: 0, padding: 16 }}>
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone={merchant.verified ? "success" : "neutral"}>
              <Check width={10} height={10} /> {merchant.verified ? "Verified seller" : "Marketplace seller"}
            </Pill>
            {product.discount ? <Pill tone="ember">−{product.discount}% today</Pill> : null}
          </div>

          {/* Who is selling this. A name alone tells a shopper nothing; the card
              gives the seller a face, a place and a rating before they buy. */}
          <div className="mt-3 flex items-center gap-3 rounded-[14px] border border-line-warm bg-bone p-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[11px] bg-ink font-display text-[15px] font-extrabold text-bone">
              {merchant.name.slice(0, 1)}
            </span>
            <div className="min-w-0 flex-1 leading-tight">
              <div className="flex items-center gap-1.5">
                {product.ownership === "platform" ? (
                  <span className="truncate text-[13px] font-semibold text-ink">
                    {product.soldBy || "Ferixas"}
                  </span>
                ) : (
                  <Link
                    href={`/store/${merchant.slug}`}
                    className="truncate text-[13px] font-semibold text-ink transition-colors hover:text-ember"
                  >
                    {merchant.name}
                  </Link>
                )}
                {merchant.verified ? (
                  <span className="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-pine text-white">
                    <Check width={10} height={10} />
                  </span>
                ) : null}
              </div>
              <span className="mt-0.5 block truncate font-mono text-[11px] uppercase tracking-[0.12em] text-ink-soft">
                {product.ownership === "platform" ? (
                  "Sold and shipped by Ferixas"
                ) : (
                  <>
                    {merchant.location}
                    {typeof merchant.rating === "number" ? ` · ${merchant.rating.toFixed(1)} ★` : ""}
                  </>
                )}
              </span>
            </div>
            {product.ownership === "platform" ? (
              <span className="shrink-0 rounded-[9px] border border-line-warm px-3 py-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.1em] text-ink-soft">
                Official
              </span>
            ) : (
              <Link
                href={`/store/${merchant.slug}`}
                className="shrink-0 rounded-[9px] border border-line-warm px-3 py-1.5 text-[11px] font-semibold text-ink transition-colors hover:border-ember hover:text-ember"
              >
                Visit store
              </Link>
            )}
          </div>
          <h1 className="mt-1.5 font-display text-[27px] font-semibold leading-tight text-ink sm:text-[32px]">
            {product.title}
          </h1>

          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Stars value={product.rating} />
            <span className="font-mono text-[11px] text-ink-soft">
              {typeof product.rating === "number" ? product.rating.toFixed(1) : "—"} · {compact(product.reviewCount || 0)} reviews
            </span>
          </div>

          <div className="mt-5 flex flex-wrap items-end gap-4 border-y border-line-warm py-4">
            <span className="fxb-price">
              <b style={{ fontSize: 26 }}>{money(product.price)}</b>
              {product.compareAt ? <s style={{ fontSize: 14 }}>{money(product.compareAt)}</s> : null}
            </span>
            <StockNote status={product.stockStatus ?? "in_stock"} />
          </div>

          <AddToCartForm
            productId={product.id}
            documentId={product.sectionDocumentId}
            sectionId={product.sectionId}
            expectedPrice={product.price}
            className="mt-5 grid gap-4"
            showButton={false}
          >
            <input type="hidden" name="productId" value={product.id} />
            {(product.variants ?? []).length ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {(product.variants ?? []).map((variant) => (
                  <label key={variant.name} className="block">
                    <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-ink-soft">{variant.name}</span>
                    <select
                      name={`variant_${variant.name}`}
                      className="mt-1.5 h-10 w-full rounded-[2px] border border-line-warm bg-panel px-2 text-[13px] text-ink outline-none focus:border-ink"
                    >
                      {variant.values.map((value) => (
                        <option key={value} value={value}>
                          {value}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2">
                <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-ink-soft">Qty</span>
                <select
                  name="qty"
                  defaultValue="1"
                  className="h-10 rounded-[10px] border border-line-warm bg-panel-hi px-3 text-[13px] text-ink outline-none transition-colors focus:border-ember"
                >
                  {Array.from({ length: maxQuantity }, (_, i) => i + 1).map((qty) => (
                    <option key={qty} value={qty}>
                      {qty}
                    </option>
                  ))}
                </select>
              </label>
              <AddToCartButton
                label={product.stockStatus === "out_of_stock" ? "Out of stock" : "Add to cart"}
                disabled={product.stockStatus === "out_of_stock"}
                className="flex-1 sm:flex-none sm:px-8"
              />
            </div>

            {/* On a phone the buy control scrolls away, so it travels with the
                shopper. Two submit buttons, one form, one action — no extra state. */}
            <div className="sticky bottom-[72px] z-20 -mx-4 mt-1 flex items-center gap-3 border-t border-line-warm bg-bone/95 px-4 py-3 backdrop-blur sm:-mx-5 lg:hidden">
              <span className="min-w-0 shrink-0">
                <span className="block font-display text-[17px] font-bold leading-none text-ink">
                  {money(product.price)}
                </span>
                {product.compareAt ? (
                  <span className="mt-0.5 block font-mono text-[11px] text-ink-soft line-through">
                    {money(product.compareAt)}
                  </span>
                ) : null}
              </span>
              <span className="flex-1">
                <AddToCartButton
                  label={product.stockStatus === "out_of_stock" ? "Out of stock" : "Add to cart"}
                  disabled={product.stockStatus === "out_of_stock"}
                  className="w-full"
                />
              </span>
            </div>
          </AddToCartForm>

          <form action={toggleWishlistAction} className="mt-3">
            <input type="hidden" name="productId" value={product.id} />
            <input type="hidden" name="back" value={`/product/${product.slug}`} />
            <button
              type="submit"
              className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-line-warm px-4 py-2.5 text-[13px] font-medium text-ink transition-colors hover:border-ember/60 hover:text-ember"
            >
              <Heart width={15} height={15} fill={isSaved ? "currentColor" : "none"} className={isSaved ? "text-ember" : ""} />
              {isSaved ? "Saved for later" : "Save for later"}
            </button>
          </form>

          {/* Description and bullets were loose text under the buttons. Given a
              heading they read as their own part of the page, which is what they
              are. No new block type: this page's types are fixed. */}
          <div className="mt-6 border-t border-line-warm pt-4">
            <Eyebrow>About this item</Eyebrow>
            <p className="mt-2.5 text-[14px] leading-relaxed text-ink-soft">{product.description}</p>
          </div>
          <ul className="mt-4 grid gap-2">
            {(product.bullets ?? []).map((bullet) => (
              <li key={bullet} className="flex items-start gap-2.5 text-[13.5px] text-ink">
                <Check width={14} height={14} className="mt-[3px] shrink-0 text-ember" />
                {bullet}
              </li>
            ))}
          </ul>

        </div> : null}

        {sectionVisible("delivery_block") ? <section style={{ order: sectionPosition("delivery_block") }} className="grid gap-3 rounded-[16px] border border-line-warm bg-panel p-4 lg:col-span-2">
            {(shipping ?? []).map((option) => (
              <div key={option.label} className="flex items-start gap-2.5">
                <Truck width={15} height={15} className="mt-[2px] shrink-0 text-ember" />
                <span className="text-[13px] text-ink">
                  <span className="font-medium">{option.label}</span>
                  <span className="block text-[12.5px] text-ink-soft">{option.detail}</span>
                </span>
              </div>
            ))}
            <div className="flex items-start gap-2.5 border-t border-line-warm pt-3">
              <RotateCcw width={15} height={15} className="mt-[2px] shrink-0 text-ember" />
              <span className="text-[13px] text-ink">{returns}</span>
            </div>
            <div className="flex items-start gap-2.5">
              <MapPin width={15} height={15} className="mt-[2px] shrink-0 text-ember" />
              <span className="text-[13px] text-ink">Dispatched from {merchant.location}</span>
            </div>
          </section> : null}
      {sectionVisible("reviews") && reviews.length > 0 ? <section style={{ order: sectionPosition("reviews") }} className="mt-8 grid gap-10 lg:col-span-2 lg:grid-cols-[280px_1fr]">
        <div>
          <Eyebrow>Ratings</Eyebrow>
          <div className="mt-3">
            <RatingBars breakdown={product.ratingBreakdown} total={product.reviewCount} rating={product.rating ?? 0} />
          </div>
        </div>
        <div>
          <SectionHead title="Reviews" />
          <ReviewList reviews={reviews} />

          <div className="mt-8 rounded-[16px] border border-line-warm bg-panel p-5">
            <Eyebrow>Write a review</Eyebrow>
            <p className="mt-1.5 text-[13px] text-ink-soft">
              Reviews are attached to your account, so you can edit or delete them later.
            </p>
            <div className="mt-4">
              <ReviewForm productId={product.id} returnTo={`/product/${product.slug}`} />
            </div>
          </div>
        </div>
      </section> : null}
      </div>

      {relatedSection && relatedProducts.length ? (
        <section style={{ order: sectionPosition("product_carousel") }} className="mt-14">
          <SectionHead
            title={relatedSection.title ?? "Related products"}
            action={String(relatedSection.seeAll) !== "false" ? (
              <Link
                href={`/store/${merchant.slug}`}
                className="group inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-ink-soft transition-colors hover:text-ember"
              >
                Visit the store
                <ArrowRight width={14} height={14} className="transition-transform group-hover:translate-x-0.5" />
              </Link>
            ) : null}
          />
          {String(relatedSection.layout ?? "horizontal") === "groups" ? (
            <SetSwiper products={relatedProducts} savedIds={saved} across={relatedAcross} rowsPerSet={Number(relatedSection.rowsPerSet) || 2} />
          ) : String(relatedSection.layout) === "grid" ? (
            <div className="fxb-grid" style={{ padding: 0 }}>
              {relatedProducts.map((item) => (
                <BoardProductCard key={item.id ?? item.slug} product={item} showAdd={false} />
              ))}
            </div>
          ) : (
            <HorizontalRail products={relatedProducts} savedIds={saved} across={relatedAcross} />
          )}
        </section>
      ) : null}

    </div>
  );
}
