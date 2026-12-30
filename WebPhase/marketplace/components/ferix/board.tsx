import Link from "next/link";
import type { Category, Collection, HomeFeed, Merchant, Product } from "@/lib/api";
import { assetUrl } from "@/lib/api";
import { money } from "@/lib/format";
import { AddToCartForm } from "@/components/ferix/add-to-cart";
import { RenderSections, isSectionOn, safeSectionHref, type HomePayload, type Section } from "@/components/ferix/render-sections";
import { CategoryDeck } from "@/components/ferix/category-deck";
import { BrandRail } from "@/components/ferix/brand-rail";
import { SellerCard } from "@/components/ferix/seller-card";
import { FlashSaleBand } from "@/components/ferix/flash-sale";
import { DealCards } from "@/components/ferix/deal-cards";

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

// ── hero ──────────────────────────────────────────────────────────────────

export function BoardHero({ section }: { section: AnySection }) {
  const slides = Array.isArray(section.slides) ? (section.slides as { src?: string }[]) : [];
  const first = slides[0]?.src;
  const art = assetUrl(
    (section.bannerUrl as string) || (typeof first === "string" ? first : "") || null,
  );
  // Same box, same fade, same copy over it - a clip drops into the still's place
  // without the band changing size or the page looking like a different page.
  const artIsVideo =
    String(section.kind ?? "") === "video" || /\.(mp4|webm|mov|m4v)(?:$|\?)/i.test(art || "");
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
          {artIsVideo ? (
            <video src={art} autoPlay muted loop playsInline preload="metadata" aria-hidden="true" />
          ) : (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img src={art} alt="" />
          )}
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
        href={safeSectionHref(section.seeAllHref ?? section.ctaHref, "/departments")}
        linkLabel={String(section.ctaLabel ?? "") || "See all"}
      />
      {/* The departments overlap and slide. The records, the order and the limit
          are the same ones the grid used, so the console still drives it. */}
      <CategoryDeck categories={shown} />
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
      {product.stockStatus !== "out_of_stock" ? (
        showAdd ? (
          <AddToCartForm productId={product.id} className="fxb-add-form" showButton={false}>
            <input type="hidden" name="productId" value={product.id} />
            <input type="hidden" name="qty" value="1" />
            <button type="submit" className="fxb-add">
              Add to cart
            </button>
          </AddToCartForm>
        ) : (
          /* A card without the full button still has to be addable; the shopper
             should never have to open the product just to reach the cart. */
          <AddToCartForm productId={product.id} className="fxb-plus-form" showButton={false}>
            <input type="hidden" name="productId" value={product.id} />
            <input type="hidden" name="qty" value="1" />
            <button type="submit" className="fxb-plus" aria-label={`Add ${product.title} to cart`}>
              <svg viewBox="0 0 16 16" aria-hidden="true" width="14" height="14">
                <path d="M8 2.5v11M2.5 8h11" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
              </svg>
            </button>
          </AddToCartForm>
        )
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

/**
 * A banner drawn in the Top pick card's own frame.
 *
 * Same 186px block, same 16px radius, same scrim, same two corner slots - the
 * pill on the left and the caption on the right. Only what sits inside changed:
 * a marketing creative and its headline instead of a product and its price.
 */
type BannerCard = {
  mediaUrl?: string | null;
  kind?: string | null;
  eyebrow?: string | null;
  title?: string | null;
  description?: string | null;
  ctaLabel?: string | null;
  ctaHref?: string | null;
};

export function BoardFeatureBanner({ banner }: { banner: BannerCard }) {
  const media = assetUrl(banner.mediaUrl ?? null);
  const isVideo =
    String(banner.kind ?? "") === "video" || /\.(mp4|webm|mov|m4v)(?:$|\?)/i.test(media || "");
  const caption = banner.eyebrow || banner.description || "";
  return (
    <Link href={banner.ctaHref || "/browse"} className="fxb-feature">
      {media
        ? isVideo
          ? <video src={media} autoPlay muted loop playsInline preload="metadata" aria-hidden="true" />
          : /* eslint-disable-next-line @next/next/no-img-element */
            <img src={media} alt="" />
        : null}
      <span className="fxb-feature-scrim" />
      {banner.ctaLabel ? <span className="fxb-feature-price">{banner.ctaLabel}</span> : null}
      <span className="fxb-feature-cap">
        {caption ? <small>{caption}</small> : null}
        <b>{banner.title}</b>
      </span>
    </Link>
  );
}

/** The list row used inside the Recommendation box. */
export function BoardListRow({ product }: { product: Product }) {
  const image = assetUrl(product.images?.[0]);
  return (
    <article className="fxb-rowcard">
      <Link href={`/product/${product.slug}`} className="fxb-rowcard-main">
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
      </Link>
      {product.stockStatus !== "out_of_stock" ? (
        <AddToCartForm productId={product.id} className="fxb-rowcard-add" showButton={false}>
          <input type="hidden" name="productId" value={product.id} />
          <input type="hidden" name="qty" value="1" />
          <button type="submit" className="fxb-plus" aria-label={`Add ${product.title} to cart`}>
            <svg viewBox="0 0 16 16" aria-hidden="true" width="14" height="14">
              <path d="M8 2.5v11M2.5 8h11" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
            </svg>
          </button>
        </AddToCartForm>
      ) : null}
    </article>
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
        href={safeSectionHref(section.seeAllHref ?? section.ctaHref, "/brands")}
        linkLabel={String(section.ctaLabel ?? "") || "See all"}
      />
      <BrandRail brands={brands.slice(0, Number(section.limit) || 8)} />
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
      <div className="fxb-storecards">
        {stores.slice(0, Number(section.limit) || 6).map((store) => (
          <SellerCard key={store.slug} store={store} />
        ))}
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
export function BoardBanner({ section }: { section: AnySection }) {
  const title = String(section.title ?? "").trim();
  if (!title) return null;
  const art = assetUrl((section.bannerUrl as string) || null);
  return (
    <div className="fxb-banner">
      {art ? (
        <div className="fxb-banner-art">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={art} alt="" loading="lazy" />
        </div>
      ) : null}
      <div className="fxb-banner-scrim" />
      <div className="fxb-banner-in">
        {String(section.kicker ?? "").trim() ? (
          <span className="fxb-lbl" style={{ color: "#e7c08a" }}>
            {String(section.kicker)}
          </span>
        ) : null}
        <h3>{title}</h3>
        {String(section.subtitle ?? "").trim() ? <p>{String(section.subtitle)}</p> : null}
        {String(section.ctaLabel ?? "").trim() ? (
          <Link href={safeSectionHref(section.ctaHref, "/stores")} className="fxb-pill">
            {String(section.ctaLabel)}
          </Link>
        ) : null}
      </div>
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
    // What the server resolved for this section wins: it is the console's answer
    // (a rule, a sale, a hand-picked list). The legacy buckets below are only a
    // fallback for sections that never got a placement.
    const placed = home.placements?.[String(section.id ?? "")];
    if (placed && placed.length) return placed;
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
            // The text chip row that used to sit here repeated, as bare labels,
            // the departments the deck now shows as cards. Removing it leaves one
            // statement of the departments instead of two.
            return <BoardPromo key={section.id ?? index} section={row} />;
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
            // A timed campaign is not a product grid with a nicer heading: it
            // has its own clock, its own words and its own colours, all set in
            // the console. The presentation decides, so the same stored section
            // can be a plain row today and a campaign tomorrow without moving.
            if (String(row.presentation ?? "") === "flash_sale") {
              const items = pool(row);
              if (!items.length) return null;
              const endsAt = String(row.endsAt ?? "").trim();
              return (
                <FlashSaleBand
                  key={section.id ?? index}
                  title={String(row.title ?? row.name ?? "Flash sale")}
                  eyebrow={row.eyebrow ? String(row.eyebrow) : undefined}
                  subtitle={row.subtitle ? String(row.subtitle) : undefined}
                  endsAt={endsAt || undefined}
                  countdownLabel={row.countdownLabel ? String(row.countdownLabel) : undefined}
                  // No end time, no countdown: "Ends in" with nothing after it is
                  // not a sentence.
                  showCountdown={row.showCountdown !== false && Boolean(endsAt)}
                  showDiscountBadges={row.showDiscountBadges !== false}
                  showViewAll={row.showViewAll !== false}
                  ctaLabel={String(row.ctaLabel ?? "") || "See all"}
                  href={safeSectionHref(row.seeAllHref ?? row.ctaHref, "/browse?sort=discount")}
                  backgroundColor={(row.backgroundColor ?? row.background) as string | undefined}
                  accentColor={(row.accentColor ?? row.accent) as string | undefined}
                  textColor={row.textColor as string | undefined}
                  timerBackgroundColor={row.timerBackgroundColor as string | undefined}
                  timerTextColor={row.timerTextColor as string | undefined}
                  products={items}
                  savedIds={saved}
                  display={{ showLabel: true, showCompareAt: true, showSectionPrice: true }}
                />
              );
            }
            // The second discount template: same record, same rule, drawn as the
            // Popular Items card. The console switches it by changing one word.
            if (String(row.presentation ?? "") === "deal_cards") {
              const items = pool(row);
              if (!items.length) return null;
              return (
                <section key={section.id ?? index} className="fxb-sec">
                  <BoardSectionHead
                    label={String(row.kicker ?? row.eyebrow ?? "")}
                    title={String(row.title ?? "Special deal")}
                    href={safeSectionHref(row.seeAllHref ?? row.ctaHref, "/browse?sort=discount")}
                    linkLabel={String(row.ctaLabel ?? "") || "See all"}
                  />
                  <DealCards
                    products={items}
                    endsAt={String(row.endsAt ?? "") || undefined}
                    sellerName={String(row.sellerName ?? "") || undefined}
                  />
                </section>
              );
            }
            return <BoardProductGrid key={section.id ?? index} section={row} products={pool(row)} />;
          case "brand_carousel":
            return <BoardBrands key={section.id ?? index} section={row} brands={home.brands ?? []} />;
          case "featured_stores":
            return <BoardStores key={section.id ?? index} section={row} stores={home.stores ?? []} />;
          case "hero_slim":
            return <BoardBanner key={section.id ?? index} section={row} />;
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
