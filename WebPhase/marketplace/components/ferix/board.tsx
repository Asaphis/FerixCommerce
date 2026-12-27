import Link from "next/link";
import type { Category, Collection, HomeFeed, Merchant, Product } from "@/lib/api";
import { assetUrl } from "@/lib/api";
import { money } from "@/lib/format";
import { AddToCartForm } from "@/components/ferix/add-to-cart";
import { RenderSections, isSectionOn, safeSectionHref, type HomePayload, type Section } from "@/components/ferix/render-sections";

/**
 * The storefront, drawn to the approved board.
 *
 * These components exist because the generic section renderer produces a
 * different arrangement — its own paddings, its own card, its own section head —
 * and no amount of utility tweaking made a page look like the board it was
 * approved against. So the board's own structure is reproduced here, class by
 * class, and the CMS document is composed through it.
 *
 * Anything the board has no block for still renders through the old renderer,
 * so a section an operator adds never disappears.
 */

type AnySection = Section & Record<string, unknown>;

const SCALE = {
  hero: "clamp(26px, 7vw, 40px)",
};

// ── primitives ────────────────────────────────────────────────────────────

export function BoardSectionHead({
  label,
  title,
  href,
  linkLabel,
}: {
  label?: string;
  title: string;
  href?: string;
  linkLabel?: string;
}) {
  return (
    <div className="fxb-sec-head">
      <div>
        {label ? <span className="fxb-lbl">{label}</span> : null}
        <h2>{title}</h2>
      </div>
      {href ? (
        <Link href={href} className="fxb-more">
          {linkLabel || "See all"}
        </Link>
      ) : null}
    </div>
  );
}

export function BoardChips({ categories }: { categories: Category[] }) {
  return (
    <div className="fxb-chips">
      <Link href="/departments" className="fxb-chip fxb-on">
        All
      </Link>
      {categories
        .filter((category) => category.showInNav !== false)
        .slice(0, 8)
        .map((category) => (
          <Link key={category.slug} href={`/category/${category.slug}`} className="fxb-chip">
            {category.name}
          </Link>
        ))}
    </div>
  );
}

// ── hero ──────────────────────────────────────────────────────────────────

export function BoardHero({ section }: { section: AnySection }) {
  const slides = Array.isArray(section.slides) ? (section.slides as { src?: string }[]) : [];
  const first = slides[0]?.src;
  const art = assetUrl(
    (section.bannerUrl as string) || (typeof first === "string" ? first : "") || null,
  );
  const title = String(section.title ?? "").trim();
  const subtitle = String(section.subtitle ?? "").trim();
  const eyebrow = String(section.kicker ?? section.eyebrow ?? "").trim();
  const ctaLabel = String(section.ctaLabel ?? "").trim();
  const ctaHref = safeSectionHref(section.ctaHref, "/browse");
  const secondLabel = String(section.secondaryLabel ?? "").trim();
  const secondHref = safeSectionHref(section.secondaryHref, "/stores");

  // The board splits the headline so its last clause can carry the amber.
  const cut = title.lastIndexOf(" ");
  const lead = cut > 0 ? title.slice(0, cut) : title;
  const tail = cut > 0 ? title.slice(cut + 1) : "";

  return (
    <section className="fxb-hero">
      {art ? (
        <div className="fxb-hero-art">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={art} alt="" />
        </div>
      ) : null}
      <div className="fxb-hero-fade" />
      <div className="fxb-hero-in">
        {eyebrow ? <span className="fxb-lbl">{eyebrow}</span> : null}
        <h1 style={{ fontSize: SCALE.hero }}>
          {lead}
          {tail ? (
            <>
              <br />
              <em>{tail}</em>
            </>
          ) : null}
        </h1>
        {subtitle ? <p>{subtitle}</p> : null}
        <div className="fxb-cta">
          {ctaLabel ? (
            <Link href={ctaHref} className="fxb-btn">
              {ctaLabel}
            </Link>
          ) : null}
          {secondLabel ? (
            <Link href={secondHref} className="fxb-btn fxb-ghost">
              {secondLabel}
            </Link>
          ) : null}
        </div>
        {slides.length > 1 ? (
          <div className="fxb-dots">
            {slides.map((_, index) => (
              <i key={index} className={index === 0 ? "fxb-on" : undefined} />
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}

export function BoardPromo({ section }: { section: AnySection }) {
  const message = String(section.message ?? section.title ?? "").trim();
  if (!message) return null;
  return (
    <div className="fxb-promo">
      <span className="fxb-lbl">{message}</span>
      {String(section.subtitle ?? "").trim() ? <span>{String(section.subtitle)}</span> : null}
      <Link href={safeSectionHref(section.href ?? section.ctaHref, "/browse")}>
        {String(section.ctaLabel ?? "").trim() || "Shop now"}
      </Link>
    </div>
  );
}

// ── departments ───────────────────────────────────────────────────────────

/** One department, as a photograph with its name across it. */
export function BoardDepartmentCard({
  category,
  lead = false,
}: {
  category: Category;
  lead?: boolean;
}) {
  const image = assetUrl(category.image);
  return (
    <Link
      href={`/category/${category.slug}`}
      className={lead ? "fxb-offer fxb-lead" : "fxb-offer"}
    >
      {image ? (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img src={image} alt="" loading="lazy" />
      ) : null}
      <span className="fxb-scrim" />
      <span className="fxb-offer-body">
        <b className="fxb-offer-count">
          {category.count} item{category.count === 1 ? "" : "s"}
        </b>
        <strong>{category.name}</strong>
        {category.blurb ? <small>{category.blurb}</small> : null}
        <em>Shop department</em>
      </span>
    </Link>
  );
}

export function BoardDepartments({
  section,
  categories,
}: {
  section: AnySection;
  categories: Category[];
}) {
  const shown = categories
    .filter((category) => category.showAsTile !== false && String(category.showAsTile) !== "false")
    .slice(0, Number(section.limit) || 6);

  return (
    <section className="fxb-sec">
      <BoardSectionHead
        label={String(section.kicker ?? "Shop by")}
        title={String(section.title ?? "Departments")}
        href="/departments"
        linkLabel="All"
      />
      <div className="fxb-offers">
        {shown.map((category) => (
          <BoardDepartmentCard key={category.slug} category={category} />
        ))}
      </div>
    </section>
  );
}

/** A department always draws something: the board uses a glyph, so does this. */
function glyphFor(name: string): string {
  const key = name.toLowerCase();
  if (key.includes("electronic")) return "📱";
  if (key.includes("home")) return "🛋️";
  if (key.includes("fashion") || key.includes("apparel")) return "👕";
  if (key.includes("beauty")) return "💄";
  if (key.includes("sport")) return "🏃";
  if (key.includes("grocer")) return "🥬";
  return "◆";
}

// ── products ──────────────────────────────────────────────────────────────

export function BoardProductCard({
  product,
  showAdd = true,
}: {
  product: Product;
  showAdd?: boolean;
}) {
  const image = assetUrl(product.images?.[0]);
  const discount = product.discount ?? null;
  return (
    <article className="fxb-card">
      <Link href={`/product/${product.slug}`} className="fxb-thumb">
        {product.ownership === "platform" ? <span className="fxb-tag fxb-off">Ferixas</span> : null}
        {discount ? <span className="fxb-tag fxb-sale">−{discount}%</span> : null}
        <span className="fxb-heart" aria-hidden="true">
          ♡
        </span>
        {image ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img src={image} alt={product.title} loading="lazy" />
        ) : (
          <span className="fxb-thumb-fallback" aria-hidden="true" />
        )}
      </Link>
      <span className="fxb-seller">{product.soldBy || product.merchantName}</span>
      <Link href={`/product/${product.slug}`} className="fxb-name">
        {product.title}
      </Link>
      <span className="fxb-rate">
        ★ {typeof product.rating === "number" ? product.rating.toFixed(1) : "—"} · {product.reviewCount ?? 0} reviews
      </span>
      <div className="fxb-price">
        <b>{money(product.price)}</b>
        {product.compareAt ? <s>{money(product.compareAt)}</s> : null}
      </div>
      {showAdd && product.stockStatus !== "out_of_stock" ? (
        <AddToCartForm productId={product.id} className="fxb-add-form" showButton={false}>
          <input type="hidden" name="productId" value={product.id} />
          <input type="hidden" name="qty" value="1" />
          <button type="submit" className="fxb-add">
            Add to cart
          </button>
        </AddToCartForm>
      ) : null}
    </article>
  );
}

export function BoardProductGrid({
  section,
  products,
}: {
  section: AnySection;
  products: Product[];
}) {
  const limit = Number(section.limit) || 4;
  const shown = products.slice(0, limit);
  if (!shown.length) return null;
  return (
    <section className="fxb-sec">
      <BoardSectionHead
        label={String(section.kicker ?? section.eyebrow ?? "")}
        title={String(section.title ?? "Products")}
        href={safeSectionHref(section.seeAllHref ?? section.ctaHref, "/browse")}
        linkLabel={String(section.ctaLabel ?? "") || "See all"}
      />
      <div className="fxb-grid">
        {shown.map((product) => (
          <BoardProductCard
            key={product.id ?? product.slug}
            product={product}
            showAdd={String(section.layout ?? "") === "add" || section.showAdd === true}
          />
        ))}
      </div>
    </section>
  );
}

/** The one big product on Explore: photo, price pill, heart, name bottom-right. */
export function BoardFeatureCard({ product }: { product: Product }) {
  const image = assetUrl(product.images?.[0]);
  return (
    <Link href={`/product/${product.slug}`} className="fxb-feature">
      {image ? (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img src={image} alt={product.title} />
      ) : null}
      <span className="fxb-feature-scrim" />
      <span className="fxb-feature-price">{money(product.price)}</span>
      <span className="fxb-feature-heart" aria-hidden="true">
        ♡
      </span>
      <span className="fxb-feature-cap">
        <b>{product.title}</b>
        <small>{product.soldBy || product.merchantName}</small>
      </span>
    </Link>
  );
}

/** The list row used inside the Recommendation box. */
export function BoardListRow({ product }: { product: Product }) {
  const image = assetUrl(product.images?.[0]);
  return (
    <Link href={`/product/${product.slug}`} className="fxb-rowcard">
      <span className="fxb-rowcard-thumb">
        {image ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img src={image} alt="" loading="lazy" />
        ) : null}
      </span>
      <span className="fxb-rowcard-body">
        <b className="fxb-rowcard-name">{product.title}</b>
        <span className="fxb-rowcard-meta">
          {product.soldBy || product.merchantName}
          {product.category ? ` · ${product.category}` : ""}
        </span>
        <span className="fxb-rowcard-price">
          <b>{money(product.price)}</b>
          {product.compareAt ? <s>{money(product.compareAt)}</s> : null}
        </span>
      </span>
      <span className="fxb-rowcard-go">View</span>
    </Link>
  );
}

// ── brands, stores, banner ────────────────────────────────────────────────

export function BoardBrands({ section, brands }: { section: AnySection; brands: HomeFeed["brands"] }) {
  if (!brands.length) return null;
  return (
    <section className="fxb-sec">
      <BoardSectionHead
        label={String(section.kicker ?? "Brands")}
        title={String(section.title ?? "Shop by brand")}
        href="/brands"
        linkLabel="All"
      />
      <div className="fxb-badges">
        {brands.slice(0, Number(section.limit) || 8).map((brand) => (
          <BoardBrandBadge key={brand.slug} brand={brand} />
        ))}
      </div>
    </section>
  );
}

/** One brand: a small circle carrying its mark and its own name inside the disc. */
export function BoardBrandBadge({ brand }: { brand: HomeFeed["brands"][number] }) {
  const logo = assetUrl(brand.logo);
  return (
    <Link href={`/brands/${brand.slug}`} className="fxb-badge" title={brand.name}>
      {logo ? (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img src={logo} alt="" loading="lazy" />
      ) : null}
      <span className="fxb-badge-plate">
        <b>{brand.name}</b>
        <small>Brand</small>
      </span>
    </Link>
  );
}

export function BoardStores({ section, stores }: { section: AnySection; stores: Merchant[] }) {
  if (!stores.length) return null;
  return (
    <section className="fxb-sec">
      <BoardSectionHead
        label={String(section.kicker ?? "Trusted")}
        title={String(section.title ?? "Featured stores")}
        href="/stores"
        linkLabel="All"
      />
      <div className="fxb-stores">
        {stores.slice(0, Number(section.limit) || 6).map((store) => {
          const logo = assetUrl(store.logo);
          return (
            <Link key={store.slug} href={`/store/${store.slug}`} className="fxb-store">
              <span className="fxb-ava">
                {logo ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img src={logo} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                ) : (
                  store.name.slice(0, 1)
                )}
              </span>
              <div>
                <b>{store.name}</b>
                <span>
                  {store.location}
                  {typeof store.rating === "number" ? ` · ${store.rating.toFixed(1)} ★` : ""}
                </span>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

/**
 * The offer card: one photograph, one scrim, the copy laid over it.
 *
 * Taken from the reference screen, where the promo is an image with the offer
 * written across it rather than a flat block of colour beside a picture. The
 * scrim is what makes that readable - white type on a bright photograph is the
 * usual way this pattern goes wrong.
 */
export function BoardBanner({ section, banner }: { section: AnySection; banner?: any }) {
  /* A section can carry its own words and art, or point at a banner from the
     banner library. The library wins only where the section is silent, so a
     section's own copy still governs. Without this, a banner chosen in the
     console never appeared here at all: the home page renders through this
     component, and this component only ever looked at the section. */
  const title = String(banner?.headline ?? section.title ?? "").trim();
  const art = assetUrl((banner?.mediaUrl as string) || (section.bannerUrl as string) || null);
  const kicker = String(banner?.eyebrow ?? section.kicker ?? "").trim();
  const subtitle = String(banner?.body ?? section.subtitle ?? "").trim();
  const ctaLabel = String(banner?.ctaLabel ?? section.ctaLabel ?? "").trim();
  const ctaHref = (banner?.ctaHref ?? section.ctaHref) as string | undefined;
  const showText = banner?.showText !== false;
  if (!title && !art) return null;
  return (
    <div className="fxb-banner">
      {art ? (
        <div className="fxb-banner-art">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={art} alt="" loading="lazy" />
        </div>
      ) : null}
      {showText ? (
        <>
          <div className="fxb-banner-scrim" />
          <div className="fxb-banner-in">
            {kicker ? (
              <span className="fxb-lbl" style={{ color: banner?.accent || "#e7c08a" }}>
                {kicker}
              </span>
            ) : null}
            {title ? <h3>{title}</h3> : null}
            {subtitle ? <p>{subtitle}</p> : null}
            {ctaLabel ? (
              <Link href={safeSectionHref(ctaHref, "/stores")} className="fxb-pill">
                {ctaLabel}
              </Link>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  );
}

// ── the composer ──────────────────────────────────────────────────────────

/**
 * Walks the page document and draws each section with the board block that
 * matches its type. A type the board has no block for falls through to the
 * generic renderer, one section at a time, so nothing is silently dropped.
 */
export function BoardSections({
  sections,
  home,
  adverts,
  saved,
}: {
  sections: Section[];
  home: HomePayload & { brands: HomeFeed["brands"]; stores: Merchant[] };
  adverts: never[];
  saved: string[];
}) {
  const ordered = sections
    .filter((section) => section && typeof section.type === "string" && isSectionOn(section.visible, true))
    .sort((a, b) => (Number(a.position) || 0) - (Number(b.position) || 0));

  const pool = (section: AnySection): Product[] => {
    const source = String(section.source ?? "").toLowerCase();
    if (source === "new_arrivals" || source === "newest_arrivals" || source === "new") return home.newArrivals;
    if (source === "best_sellers" || source === "best") return home.trending;
    if (source === "on_sale") return home.under100;
    if (source === "official") return home.official;
    if (source === "related") return home.featured;
    return home.featured.length ? home.featured : home.trending;
  };

  return (
    <>
      {ordered.map((section, index) => {
        const row = section as AnySection;
        switch (String(section.type)) {
          case "hero_banner":
            return <BoardHero key={section.id ?? index} section={row} />;
          case "promo_strip":
            return (
              <div key={section.id ?? index}>
                <BoardPromo section={row} />
                <BoardChips categories={home.categories ?? []} />
              </div>
            );
          case "category_grid":
            return (
              <BoardDepartments
                key={section.id ?? index}
                section={row}
                categories={home.categories ?? []}
              />
            );
          case "product_grid":
          case "product_carousel":
            return <BoardProductGrid key={section.id ?? index} section={row} products={pool(row)} />;
          case "brand_carousel":
            return <BoardBrands key={section.id ?? index} section={row} brands={home.brands ?? []} />;
          case "featured_stores":
            return <BoardStores key={section.id ?? index} section={row} stores={home.stores ?? []} />;
          case "hero_slim": {
            const linked = row.bannerId
              ? (home.banners ?? []).find((b: any) => b.id === row.bannerId)
              : undefined;
            return <BoardBanner key={section.id ?? index} section={row} banner={linked} />;
          }
          case "footer":
            // The layout owns the footer; a page document may not draw one.
            return null;
          default:
            return (
              <div key={section.id ?? index}>
                {RenderSections({
                  sections: [section],
                  home,
                  adverts,
                  saved,
                  mode: "page",
                })}
              </div>
            );
        }
      })}
    </>
  );
}
