import Link from "next/link";
import { listStores } from "@/lib/api";
import { StoreCard } from "@/components/ferix/cards";
import { PageBand } from "@/components/ferix/marks";
import { PageSections, listingText } from "@/components/ferix/page-sections";
import { AutoForm } from "@/components/ferix/add-to-cart";

export const metadata = {
  title: "Stores on Ferixas",
  description: "Every active store on Ferixas, with its own catalogue and delivery terms.",
};

export default async function StoresPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; sort?: string }>;
}) {
  const { q, sort } = await searchParams;
  const { stores, total } = await listStores({ search: q, sort: sort ?? "top" });
  /* Heading and intro come from this page's console entry; the wording here is
     the fallback for a blank field. */
  const text = await listingText("marketplace_stores", { heading: "Every store on Ferixas", intro: "Each store runs its own branded shopfront, and the same catalogue feeds the marketplace. Buy from several in one order and they ship separately." });

  return (
    <main>
      {/* bands the owner adds in the console, above the list */}
      <PageSections pageType="marketplace_stores" />
      <PageBand
        eyebrow="Merchant stores"
        title={text.heading}
        body={text.intro}
        aside={
          <div className="rounded-[14px] border border-line-warm bg-bone px-5 py-3.5 text-center">
            <p className="font-display text-[22px] font-bold leading-none text-ember">{total}</p>
            <p className="mt-1.5 font-mono text-[9.5px] uppercase tracking-[0.14em] text-ink-soft">Stores trading</p>
          </div>
        }
      />

      <div className="mx-auto max-w-[1440px] px-3 sm:px-4 lg:px-12 py-7 lg:px-6 lg:py-9">
        <AutoForm action="/stores" method="get" className="flex flex-wrap items-center gap-3">
          <input
            name="q"
            defaultValue={q ?? ""}
            placeholder="Search stores by name"
            className="h-10 w-full rounded-full border border-line-warm bg-panel px-4 text-[13px] text-ink outline-none transition-colors placeholder:text-ink-soft/70 focus:border-ember/70 sm:w-[300px]"
          />
          <label className="relative flex items-center">
            <span className="sr-only">Sort stores</span>
            <select
              name="sort"
              defaultValue={sort ?? "top"}
              className="h-10 appearance-none rounded-full border border-line-warm bg-panel pl-4 pr-9 text-[12.5px] font-semibold text-ink outline-none transition-colors hover:border-ember/50 focus:border-ember"
            >
              <option value="top">Top rated</option>
              <option value="products">Most products</option>
              <option value="new">Newest</option>
            </select>
          </label>
          <noscript>
            <button type="submit" className="rounded-full border border-ember px-4 py-2.5 text-[12px] font-semibold text-ember">
              Apply
            </button>
          </noscript>
        </AutoForm>

        {stores.length ? (
          <div className="mt-7 grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-3">
            {stores.map((store) => (
              <StoreCard key={store.id} store={store} />
            ))}
          </div>
        ) : (
          <p className="mt-7 rounded-[16px] border border-dashed border-line-warm bg-panel px-6 py-12 text-center text-[13px] text-ink-soft">
            No store matches that name.{" "}
            <Link href="/stores" className="text-ember underline decoration-2 underline-offset-4">
              Show every store
            </Link>
          </p>
        )}
      </div>
    </main>
  );
}
