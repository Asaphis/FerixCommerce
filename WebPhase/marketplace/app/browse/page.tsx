import { CatalogListing, type Query } from "@/components/ferix/catalog-listing";
import { PageSections } from "@/components/ferix/page-sections";
import { getCataloguePage } from "@/lib/api";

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
  /* The list's own controls live with the page, so what the console offers is
     what this page actually does. Absent settings fall back to the old defaults. */
  const page = await getCataloguePage("marketplace_explore").catch(() => null);
  const settings = (page?.settings ?? {}) as {
    heading?: string; intro?: string; perPage?: number; defaultSort?: string; showFilters?: boolean;
    blocks?: { type: string; eyebrow?: string; title?: string; visible?: boolean }[];
  };
  return (
    <>
      {/* bands the owner adds in the console, above the results */}
      <PageSections pageType="marketplace_explore" />
      <CatalogListing
        variant="explore"
        query={query}
        basePath="/browse"
        heading={settings.heading?.trim() || "Explore"}
        intro={settings.intro?.trim() || undefined}
        perPage={settings.perPage ?? 24}
        defaultSort={settings.defaultSort ?? "relevance"}
        blocks={settings.blocks}
      />
    </>
  );
}
