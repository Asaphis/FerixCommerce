import Link from "next/link";
import { listStores, type Merchant } from "@/lib/api";
import { StoreBanner } from "@/components/ferix/store-banner";
import { SellerCard } from "@/components/ferix/seller-card";
import { StoreRow } from "@/components/ferix/store-row";
import { AutoForm } from "@/components/ferix/add-to-cart";

export const metadata = {
  title: "Stores on Ferixas",
  description: "Every store trading on Ferixas, with what it sells, where it ships from and how it trades.",
};

/**
 * The store directory.
 *
 * This is the listing: one banner for the store carrying the most stock, the
 * same card the homepage uses for the few closest behind it, then every store as
 * a row with enough on it to decide whether to open one. It leads to a store
 * profile; it is not one, and nothing here pretends to be.
 *
 * Ranking is by stock actually listed, because that is the only trading signal
 * this database can prove right now. Sales, visits and paid placement need
 * tables that do not exist yet, so no slide claims a ranking it cannot back.
 */
const SORTS = [
  { key: "top", label: "Most products" },
  { key: "products", label: "Most stock" },
  { key: "new", label: "Newest" },
] as const;

export default async function StoresPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; sort?: string }>;
}) {
  const { q, sort } = await searchParams;
  const active = (SORTS.find((s) => s.key === sort)?.key ?? "top") as string;
  const { stores, total } = await listStores({ search: q, sort: active });

  const ranked = [...stores].sort(
    (a, b) =>
      Number(b.productCount ?? 0) - Number(a.productCount ?? 0) ||
      String(a.name).localeCompare(String(b.name)),
  );
  const banner: Merchant[] = ranked.slice(0, 3);
  const featured = ranked.slice(0, 6);

  return (
    <main className="fxb-dir">
      <div className="fxb-dir-head">
        <p className="fxb-dir-kicker">Merchant stores</p>
        <h1 className="fxb-dir-title">
          {total} {total === 1 ? "store" : "stores"} trading
        </h1>
        <p className="fxb-dir-lede">
          Each store runs its own shopfront from the same catalogue. Buy from several in one order and they
          ship separately.
        </p>
      </div>

      <StoreBanner stores={banner} />

      {featured.length ? (
        <>
          <div className="fxb-dir-sect">
            <h2>
              Moving on Ferixas <em>ranked by stock</em>
            </h2>
            <Link href="#all-stores">See all</Link>
          </div>
          <div className="fxb-storecards">
            {featured.map((store) => (
              <SellerCard key={store.slug} store={store} />
            ))}
          </div>
        </>
      ) : null}

      <div className="fxb-dir-sect" id="all-stores">
        <h2>
          All stores <em>{total}</em>
        </h2>
      </div>

      <AutoForm action="/stores" method="get" className="fxb-dir-search">
        <input name="q" defaultValue={q ?? ""} placeholder="Search stores by name" aria-label="Search stores by name" />
        <input type="hidden" name="sort" value={active} />
        <button type="submit">Search</button>
      </AutoForm>

      <div className="fxb-dir-chips">
        {SORTS.map((s) => (
          <Link
            key={s.key}
            href={{ pathname: "/stores", query: { ...(q ? { q } : {}), sort: s.key } }}
            className={`fxb-dir-chip${s.key === active ? " on" : ""}`}
          >
            {s.label}
          </Link>
        ))}
      </div>

      {stores.length ? (
        <ul className="fxb-dir-rows">
          {ranked.map((store) => (
            <StoreRow key={store.slug} store={store} />
          ))}
        </ul>
      ) : (
        <p className="fxb-dir-empty">
          No store matches that name. <Link href="/stores">Show every store</Link>
        </p>
      )}
    </main>
  );
}
