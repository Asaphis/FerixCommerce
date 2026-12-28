import { assetUrl, type CatalogueBrand } from "@/lib/api";

/**
 * Brands as filled cards: a rounded square carrying the brand's own colour, its
 * mark on the colour, and its name inside at the bottom.
 *
 * The colour is not set here and not typed in anywhere. It was read from the
 * logo when the brand was saved, and stored on the brand, so the rail only draws
 * what the record already says. A brand with no logo keeps a neutral card and
 * shows its initial instead of a mark.
 *
 * A flat mark is reversed out in white so it reads on its own ink; a mark that
 * already carries a coloured shape is drawn as it was made.
 */
export function BrandRail({ brands }: { brands: CatalogueBrand[] }) {
  if (!brands.length) return null;

  return (
    <div className="fxb-brands" role="list" aria-label="Brands, scroll sideways">
      {brands.map((brand) => {
        const card = brand.brandCard || brand.brandColor || "#1B1B1B";
        const ink = brand.brandInk || "#FFFFFF";
        const logo = assetUrl(brand.logo);
        const reverse = !brand.brandPlate;

        return (
          <a
            key={brand.slug}
            className="fxb-bcard"
            href={`/brands/${brand.slug}`}
            style={{ background: card }}
            role="listitem"
          >
            <span className="fxb-bcard-pic">
              {logo ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={logo}
                  alt=""
                  loading="lazy"
                  style={reverse ? { filter: "brightness(0) invert(1)" } : undefined}
                />
              ) : (
                <em style={{ color: ink }}>{(brand.name || "?").trim().charAt(0).toUpperCase()}</em>
              )}
            </span>
            <b style={{ color: ink }}>{brand.name}</b>
          </a>
        );
      })}
    </div>
  );
}
