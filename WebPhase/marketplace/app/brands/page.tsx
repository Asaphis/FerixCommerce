import Link from "next/link";
import { assetUrl, getBrands } from "@/lib/api";
import { PageBand } from "@/components/ferix/marks";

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
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {brands.map((brand) => {
            const image = assetUrl(brand.imageUrl);
            return (
              <Link key={brand.id || brand.slug} href={`/brands/${brand.slug}`} className="group flex min-w-0 flex-col items-center rounded-[16px] border border-line-warm bg-panel px-3 py-5 transition-colors hover:border-ember/40">
                {image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={image} alt={brand.name} className="h-16 w-16 rounded-full object-cover ring-1 ring-line-warm" />
                ) : (
                  <span className="grid h-16 w-16 place-items-center rounded-full bg-bone-soft font-display text-[20px] font-bold text-ink-soft ring-1 ring-line-warm">{brand.name.slice(0, 1)}</span>
                )}
                <span className="mt-3 w-full truncate text-center text-[12px] font-semibold text-ink group-hover:text-ember">{brand.name}</span>
                {brand.description ? <span className="mt-1 line-clamp-2 text-center text-[11px] leading-relaxed text-ink-soft">{brand.description}</span> : null}
              </Link>
            );
          })}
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
