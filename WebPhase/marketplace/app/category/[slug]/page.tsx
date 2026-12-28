import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { getCategories } from "@/lib/api";
import { CatalogListing, type Query } from "@/components/ferix/catalog-listing";
import { PageSections, listingText } from "@/components/ferix/page-sections";
import { Eyebrow } from "@/components/ferix/marks";
import { assetUrl } from "@/lib/api";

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
  /* The template's intro line and list controls come from the console entry for
     "A department's page"; the name is the record's name. */
  const text = await listingText("marketplace_department", { heading: category.name });

  return (
    <>
      <section className="relative overflow-hidden border-b border-line-warm">
        {assetUrl(category.image) ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={assetUrl(category.image) as string}
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : null}
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, rgba(20,16,13,.35) 0%, rgba(20,16,13,.80) 55%, rgba(20,16,13,.97) 100%)",
          }}
        />
        <div className="relative z-10 mx-auto max-w-[1440px] px-3 pb-7 pt-5 sm:px-4 lg:px-12 lg:pb-9 lg:pt-7">
          <nav className="no-scrollbar -mx-4 flex items-center gap-2 overflow-x-auto px-4 font-mono text-[10.5px] uppercase tracking-[0.16em] text-ink-soft lg:mx-0 lg:px-0">
            <Link href="/" className="transition-colors hover:text-ember">Home</Link>
            <span className="text-ink-soft/50">/</span>
            <Link href="/browse" className="transition-colors hover:text-ember">Explore</Link>
            <span className="text-ink-soft/50">/</span>
            <span className="text-ink">{category.name}</span>
          </nav>

          <div className="mt-5 flex flex-wrap items-end justify-between gap-5">
            <div className="min-w-0">
              <Eyebrow className="text-ember">Department</Eyebrow>
              <h1 className="mt-2 font-display text-[32px] font-extrabold leading-[1.03] tracking-[-0.02em] text-white lg:text-[46px]">
                {category.name}
              </h1>
              <p className="mt-2.5 max-w-[62ch] text-[13px] leading-relaxed text-[#d8ccc0] lg:text-[14px]">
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

      {/* bands the owner adds in the console, above the listing */}
      <PageSections pageType="marketplace_department" />
      <CatalogListing
        query={query}
        basePath={`/category/${category.slug}`}
        locked={{ category: category.slug }}
        heading={category.name}
        intro={text.intro}
        perPage={text.perPage}
        defaultSort={text.defaultSort}
        showFilters={text.showFilters}
      />
    </>
  );
}
