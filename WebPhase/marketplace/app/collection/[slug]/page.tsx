import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getCollections } from "@/lib/api";
import { CatalogListing, type Query } from "@/components/ferix/catalog-listing";
import { Eyebrow } from "@/components/ferix/marks";
import { PageSections, listingText } from "@/components/ferix/page-sections";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const feed = await getCollections().catch(() => ({ collections: [] }));
  const collection = feed.collections.find((item) => item.slug === slug);
  return {
    title: collection ? `${collection.name} — Ferixas` : "Collection — Ferixas",
    description: collection?.blurb ?? "A curated edit from across the marketplace.",
  };
}

export default async function CollectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Query>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const feed = await getCollections().catch(() => ({ collections: [] }));
  const collection = feed.collections.find((item) => item.slug === slug);
  if (!collection) notFound();
  /* The template's intro line and list controls come from the console entry for
     "A collection's page"; the name itself is always the record's name. */
  const text = await listingText("marketplace_collection", { heading: collection.name });

  return (
    <>
      {/* bands the owner adds in the console, above the listing */}
      <PageSections pageType="marketplace_collection" />
      <section className="border-b border-line-warm bg-gradient-to-b from-panel to-bone">
        <div className="mx-auto max-w-[1440px] px-3 sm:px-4 lg:px-12 pb-6 pt-5 lg:px-6 lg:pb-8 lg:pt-7">
          <Link
            href="/collections"
            className="inline-flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.16em] text-ink-soft transition-colors hover:text-ember"
          >
            <ArrowLeft width={12} height={12} /> All collections
          </Link>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              <Eyebrow className="text-ember">Curated edit</Eyebrow>
              <h2 className="mt-2 font-display text-[28px] font-bold leading-[1.05] text-ink lg:text-[40px]">
                {collection.name}
              </h2>
              <p className="mt-3 max-w-[64ch] text-[13px] leading-relaxed text-ink-soft lg:text-[14px]">
                {collection.blurb}
              </p>
            </div>
            <p className="rounded-[14px] border border-line-warm bg-bone px-4 py-3 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">
              {collection.count} product{collection.count === 1 ? "" : "s"}
            </p>
          </div>
        </div>
      </section>

      <CatalogListing
        query={query}
        basePath={`/collection/${collection.slug}`}
        locked={{ collection: collection.slug }}
        heading={collection.name}
        intro={text.intro}
        perPage={text.perPage}
        defaultSort={text.defaultSort}
        showFilters={text.showFilters}
        crumbs={[
          { label: "Home", href: "/" },
          { label: "Collections", href: "/collections" },
          { label: collection.name },
        ]}
      />
    </>
  );
}
