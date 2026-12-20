import { CatalogListing, type Query } from "@/components/ferix/catalog-listing";

export const metadata = {
  title: "Explore — Ferixas",
  description: "Browse every product on the marketplace by department, price, store, and rating.",
};

/**
 * Explore: the standalone catalogue.
 *
 * It is the same listing engine the department, collection, brand and store
 * pages use — one filter contract, one sort contract, one result grid — with an
 * introductory band on top. The band's counts come from the facet response, so
 * they can never drift away from the number of products underneath.
 */
export default async function BrowsePage({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  return (
    <CatalogListing
      query={query}
      basePath="/browse"
      heading="All departments"
      crumbs={[{ label: "Home", href: "/" }, { label: "Explore" }]}
      hero={{
        eyebrow: "Explore the marketplace",
        title: "Everything, from every store",
        body:
          "One catalogue across every independent seller on Ferixas. Filter by department, price, store or rating, and everything you add still lands in a single cart.",
      }}
    />
  );
}
