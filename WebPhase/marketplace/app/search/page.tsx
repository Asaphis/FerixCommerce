import { CatalogListing } from "@/components/ferix/catalog-listing";
import { PageSections, listingText } from "@/components/ferix/page-sections";

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const raw = query.q;
  const term = Array.isArray(raw) ? raw[0] : raw;
  const text = await listingText("marketplace_search", { heading: "Search the marketplace" });
  return (
    <>
      {/* bands the owner adds in the console, above the results */}
      <PageSections pageType="marketplace_search" />
      <CatalogListing
        query={query}
        basePath="/search"
        heading={term ? `Results for “${term}”` : text.heading}
        intro={text.intro}
        perPage={text.perPage}
        defaultSort={text.defaultSort}
        showFilters={text.showFilters}
      />
    </>
  );
}
