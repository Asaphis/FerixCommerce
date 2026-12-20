import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { getCategories } from "@/lib/api";
import { CatalogListing, type Query } from "@/components/ferix/catalog-listing";
import { Eyebrow } from "@/components/ferix/marks";

/**
 * Department landing pages — the "shop" surface.
 *
 * A department band (name, description, live product count, sibling
 * departments) sits above the shared listing engine, so the filters, sort and
 * grid behave exactly the way they do on Explore.
 */
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const feed = await getCategories().catch(() => ({ categories: [] }));
  const category = feed.categories.find((item) => item.slug === slug);
  return {
    title: category ? `${category.name} — Ferixas` : "Department — Ferixas",
    description: category?.blurb ?? "Shop this department across every merchant store on Ferixas.",
  };
}

export default async function CategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Query>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const feed = await getCategories().catch(() => ({ categories: [] }));
  const category = feed.categories.find((item) => item.slug === slug);
  if (!category) notFound();

  const siblings = feed.categories.filter((item) => item.slug !== category.slug).slice(0, 7);

  return (
    <>
      <section className="border-b border-line-warm bg-gradient-to-b from-panel to-bone">
        <div className="mx-auto max-w-[1440px] px-3 sm:px-4 lg:px-12 pb-6 pt-5 lg:px-6 lg:pb-8 lg:pt-7">
          <nav className="no-scrollbar -mx-4 flex items-center gap-2 overflow-x-auto px-4 font-mono text-[10.5px] uppercase tracking-[0.16em] text-ink-soft lg:mx-0 lg:px-0">
            <Link href="/" className="transition-colors hover:text-ember">Home</Link>
            <span className="text-ink-soft/50">/</span>
            <Link href="/browse" className="transition-colors hover:text-ember">Explore</Link>
            <span className="text-ink-soft/50">/</span>
            <span className="text-ink">{category.name}</span>
          </nav>

          <div className="mt-4 flex flex-wrap items-end justify-between gap-5">
            <div className="min-w-0">
              <Eyebrow className="text-ember">Department</Eyebrow>
              <h1 className="mt-2 font-display text-[30px] font-bold leading-[1.04] text-ink lg:text-[44px]">
                {category.name}
              </h1>
              <p className="mt-2.5 max-w-[62ch] text-[13px] leading-relaxed text-ink-soft lg:text-[14px]">
                {category.blurb}
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              <div className="rounded-[14px] border border-line-warm bg-bone px-4 py-3">
                <p className="font-display text-[20px] font-bold leading-none text-ember">{category.count}</p>
                <p className="mt-1.5 font-mono text-[9.5px] uppercase tracking-[0.14em] text-ink-soft">
                  Product{category.count === 1 ? "" : "s"}
                </p>
              </div>
              <Link
                href="/browse"
                className="grid place-items-center rounded-[14px] border border-line-warm bg-bone px-4 py-3 font-mono text-[9.5px] uppercase tracking-[0.14em] text-ink-soft transition-colors hover:border-ember/50 hover:text-ember"
              >
                Browse all
              </Link>
            </div>
          </div>

          {siblings.length ? (
            <div className="no-scrollbar -mx-4 mt-5 flex gap-1.5 overflow-x-auto px-4 lg:mx-0 lg:flex-wrap lg:px-0">
              {siblings.map((sibling) => (
                <Link
                  key={sibling.slug}
                  href={`/category/${sibling.slug}`}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line-warm bg-bone px-3 py-1.5 font-mono text-[10.5px] uppercase tracking-[0.1em] text-ink-soft transition-colors hover:border-ember/50 hover:text-ink"
                >
                  {sibling.name}
                  <ArrowRight width={11} height={11} />
                </Link>
              ))}
            </div>
          ) : null}
        </div>
      </section>

      <CatalogListing
        query={query}
        basePath={`/category/${category.slug}`}
        locked={{ category: category.slug }}
        heading={category.name}
      />
    </>
  );
}
