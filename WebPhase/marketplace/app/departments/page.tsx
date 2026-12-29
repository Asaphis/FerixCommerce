import Link from "next/link";
import { assetUrl, getCategories } from "@/lib/api";
import { PageBand } from "@/components/ferix/marks";

export const metadata = {
  title: "Departments — Ferixas",
  description: "Every department on the Ferixas marketplace, and what each one holds.",
};

/**
 * The departments index.
 *
 * This is where a section's "See all" lands: a full page of departments, not a
 * filter applied to Explore. Each tile opens that department's own page
 * (/category/<slug>), which carries the banner, the sub-departments and the
 * listing. A department can appear here before it holds any products.
 */
export default async function DepartmentsPage() {
  const { categories } = await getCategories().catch(() => ({ categories: [] }));
  const published = categories.filter((category) => category.showAsTile !== false);

  return (
    <main className="fxb-root">
      <PageBand
        eyebrow="Shop by department"
        title="All departments"
        body="Every department the marketplace publishes. Open one to see its products; a department can be listed before its first product goes live."
        aside={
          <div className="rounded-[14px] border border-line-warm bg-bone px-5 py-3.5 text-center">
            <p className="font-display text-[22px] font-bold leading-none text-ember">{published.length}</p>
            <p className="mt-1.5 font-mono text-[9.5px] uppercase tracking-[0.14em] text-ink-soft">Departments</p>
          </div>
        }
      />

      <div className="mx-auto max-w-[1360px] px-4 py-7 lg:px-6 lg:py-10">
        {published.length ? (
          <div className="fxb-directory">
            {published.map((category) => {
              const image = assetUrl(category.image);
              const count = category.count ?? 0;
              return (
                <Link key={category.slug} href={`/category/${category.slug}`} className="fxb-dirtile">
                  {image ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img src={image} alt="" loading="lazy" />
                  ) : null}
                  <span className="fxb-dirtile-scrim" />
                  <span className="fxb-dirtile-body">
                    <b>
                      {count} item{count === 1 ? "" : "s"}
                    </b>
                    <strong>{category.name}</strong>
                  </span>
                </Link>
              );
            })}
          </div>
        ) : (
          <p className="rounded-[16px] border border-dashed border-line-warm bg-panel px-4 py-10 text-center text-[13px] text-ink-soft">
            Departments will appear here once the marketplace publishes one.
          </p>
        )}
      </div>
    </main>
  );
}
