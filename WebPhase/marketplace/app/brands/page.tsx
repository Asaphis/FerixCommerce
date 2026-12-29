import Link from "next/link";
import { assetUrl, getBrands } from "@/lib/api";
import { PageBand } from "@/components/ferix/marks";

export const metadata = {
  title: "Brands — Ferixas",
  description: "Every brand on the Ferixas marketplace, each in its own colour.",
};

/**
 * The brand directory.
 *
 * Where a brand section's "See all" lands: every brand as a full card, drawn in
 * the colour read from the brand's own logo. Each opens that brand's page
 * (/brands/<slug>), which lists the brand's products and the stores selling them.
 */
export default async function BrandsPage() {
  const { brands } = await getBrands().catch(() => ({ brands: [] }));

  return (
    <main className="fxb-root">
      <PageBand
        eyebrow="Brand directory"
        title="All brands"
        body="Every brand in the catalogue. Open one to see its products, and which stores are selling them."
        aside={
          <div className="rounded-[14px] border border-line-warm bg-bone px-5 py-3.5 text-center">
            <p className="font-display text-[22px] font-bold leading-none text-ember">{brands.length}</p>
            <p className="mt-1.5 font-mono text-[9.5px] uppercase tracking-[0.14em] text-ink-soft">Brands</p>
          </div>
        }
      />

      <div className="mx-auto max-w-[1360px] px-4 py-7 lg:px-6 lg:py-10">
        {brands.length ? (
          <div className="fxb-brandgrid">
            {brands.map((brand) => {
              const card = brand.brandCard || brand.brandColor || "#1B1B1B";
              const ink = brand.brandInk || "#FFFFFF";
              const logo = assetUrl(brand.logo);
              return (
                <Link
                  key={brand.slug}
                  href={`/brands/${brand.slug}`}
                  className="fxb-bcard"
                  style={{ background: card }}
                >
                  <span className="fxb-bcard-pic">
                    {logo ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={logo}
                        alt=""
                        loading="lazy"
                        style={brand.brandPlate ? undefined : { filter: "brightness(0) invert(1)" }}
                      />
                    ) : (
                      <em style={{ color: ink }}>{(brand.name || "?").trim().charAt(0).toUpperCase()}</em>
                    )}
                  </span>
                  <b style={{ color: ink }}>{brand.name}</b>
                </Link>
              );
            })}
          </div>
        ) : (
          <p className="rounded-[16px] border border-dashed border-line-warm bg-panel px-4 py-10 text-center text-[13px] text-ink-soft">
            Brands will appear here once the marketplace publishes one.
          </p>
        )}
      </div>
    </main>
  );
}
