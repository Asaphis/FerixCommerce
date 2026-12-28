import { getCollections } from "@/lib/api";
import { CollectionCard } from "@/components/ferix/cards";
import { EmptyState, LinkButton, PageBand } from "@/components/ferix/marks";
import { PageSections, listingText } from "@/components/ferix/page-sections";

export const metadata = {
  title: "Collections — Ferixas",
  description: "Curated edits that pull products from across every merchant store on the marketplace.",
};

export default async function CollectionsPage() {
  const feed = await getCollections().catch(() => ({ collections: [] }));
  /* Heading and intro come from this page's console entry; the wording here is
     the fallback for a blank field. */
  const text = await listingText("marketplace_collections", { heading: "Collections", intro: "Each edit gathers products from several sellers around one idea, so you can shop a look or a need without hopping between storefronts. Everything still goes into one cart." });

  return (
    <main>
      {/* bands the owner adds in the console, above the list */}
      <PageSections pageType="marketplace_collections" />
      <PageBand
        eyebrow="Curated edits"
        title={text.heading}
        body={text.intro}
        aside={
          <div className="rounded-[14px] border border-line-warm bg-bone px-5 py-3.5 text-center">
            <p className="font-display text-[22px] font-bold leading-none text-ember">{feed.collections.length}</p>
            <p className="mt-1.5 font-mono text-[9.5px] uppercase tracking-[0.14em] text-ink-soft">Edits live</p>
          </div>
        }
      />

      <div className="mx-auto max-w-[1440px] px-3 sm:px-4 lg:px-12 py-7 lg:px-6 lg:py-9">
        {feed.collections.length ? (
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-3">
            {feed.collections.map((collection) => (
              <CollectionCard key={collection.slug} collection={collection} />
            ))}
          </div>
        ) : (
          <EmptyState
            title="No collections published yet"
            body="New edits are put together regularly. Browse the departments in the meantime."
            action={<LinkButton href="/browse">Browse everything</LinkButton>}
          />
        )}
      </div>
    </main>
  );
}
