import Link from "next/link";
import { assetUrl, getBrands } from "@/lib/api";
import { PageBand } from "@/components/ferix/marks";
import { BoardBrandBadge } from "@/components/ferix/board";

export const metadata = {
  title: "Brands — Ferixas",
  description: "Discover brands available from sellers on the Ferixas marketplace.",
};

export default async function BrandsPage() {
  const { brands } = await getBrands().catch(() => ({ brands: [] }));

  return (
    <main>
      <PageBand
        eyebrow="Brand directory"
        title="Shop by brand"
        body="Explore the brands managed by Ferixas and browse everything each one has in the catalogue."
        aside={
          <div className="rounded-[14px] border border-line-warm bg-bone px-5 py-3.5 text-center">
            <p className="font-display text-[22px] font-bold leading-none text-ember">{brands.length}</p>
            <p className="mt-1.5 font-mono text-[9.5px] uppercase tracking-[0.14em] text-ink-soft">Brands</p>
          </div>
        }
      />
      <div className="mx-auto max-w-[1440px] px-3 sm:px-4 lg:px-12 py-7 lg:px-6 lg:py-9">
      {brands.length ? (
        <div className="fxb-badges" style={{ flexWrap: "wrap", padding: 0 }}>
          {brands.map((brand) => (
            <BoardBrandBadge key={brand.id || brand.slug} brand={brand} />
          ))}
        </div>
      ) : (
        <p className="rounded-[16px] border border-dashed border-line-warm bg-panel px-4 py-10 text-center text-[13px] text-ink-soft">
          Brands will appear here when they are added by the marketplace team.
        </p>
      )}
      </div>
    </main>
  );
}
