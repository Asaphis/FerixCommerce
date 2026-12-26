import Link from "next/link";
import {
  ArrowRight,
  Check,
  CreditCard,
  Heart,
  Package,
  RotateCcw,
  Star,
  Store,
  Truck,
  Wallet,
} from "lucide-react";
import { requireAccount } from "@/lib/data";
import { getShipping, assetUrl } from "@/lib/api";
import { reorderAction } from "@/lib/actions";
import { AccountShell } from "@/components/ferix/account-shell";
import { ProductRail } from "@/components/ferix/cards";
import { Eyebrow, Plate, Pill } from "@/components/ferix/marks";
import { dateShort, money, relative } from "@/lib/format";
import {
  activeOrder,
  byNewest,
  itemsSummary,
  orderStages,
  statusHeadline,
  statusLabel,
  statusTone,
} from "@/lib/orders";
import { cn } from "@/lib/utils";

const SHORT_STAGE: Record<string, string> = {
  "Order placed": "Placed",
  "Payment confirmed": "Paid",
  "Packed by seller": "Packed",
  "In transit": "Transit",
  Delivered: "Delivered",
};

export default async function AccountPage() {
  const account = await requireAccount();
  const { user, orders, wishlist, addresses, stats } = account;
  const shipping = await getShipping().catch(() => null);

  const focus = activeOrder(orders);
  const stages = focus ? orderStages(focus) : [];
  const recent = byNewest(orders).slice(0, 4);
  const defaultAddress = addresses.find((address) => address.isDefault) ?? addresses[0];
  const savedIds = wishlist.map((product) => product.id);

  // Reorder shortcuts: the first item of each of the three most recent orders.
  const buyAgain = byNewest(orders)
    .slice(0, 3)
    .flatMap((order) => (order.items[0] ? [{ order, item: order.items[0] }] : []));

  return (
    <AccountShell
      account={account}
      title="Overview"
    >
      {/* ── tracking ───────────────────────────────────────────────── */}
      {focus ? (
        <section className="overflow-hidden rounded-[3px] rounded-tr-[16px] border border-line-warm bg-panel text-ink shadow-[0_4px_18px_rgba(16,45,67,0.06)]">
          <div className="lg:grid lg:grid-cols-[1.6fr_1fr]">
            <div className="p-4 sm:p-5 lg:p-6">
              <div className="flex flex-wrap items-center gap-2.5">
                <Pill tone={statusTone(focus.fulfillment)}>
                  <Truck width={12} height={12} strokeWidth={2.4} />
                  {statusLabel(focus.fulfillment)}
                </Pill>
                <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-soft">
                  {focus.number}
                </span>
              </div>

              <h2 className="mt-3 font-display text-[20px] font-semibold leading-tight text-ink sm:text-[25px]">
                {statusHeadline(focus)}
              </h2>
              <p className="mt-1 font-mono text-[10.5px] uppercase tracking-[0.12em] text-ink-soft">
                {focus.items.length} item{focus.items.length === 1 ? "" : "s"} · {money(focus.total)}
                {focus.carrier ? ` · ${focus.carrier}` : ""}
                {focus.tracking ? ` · ${focus.tracking}` : ""}
              </p>

              <ol className="mt-5 grid grid-cols-5 gap-1">
                {stages.map((stage) => (
                  <li key={stage.label}>
                    <div className="flex items-center gap-1">
                      <span
                        className={cn(
                          "grid h-4 w-4 shrink-0 place-items-center rounded-full",
                          stage.state === "done" && "bg-ember text-[#1a1209]",
                          stage.state === "current" && "bg-ember text-[#1a1209]",
                          stage.state === "todo" && "border-2 border-line-warm",
                        )}
                      >
                        {stage.state === "done" ? <Check width={10} height={10} strokeWidth={3.2} /> : null}
                        {stage.state === "current" ? <span className="h-1.5 w-1.5 rounded-full bg-void" /> : null}
                      </span>
                      {stage.state !== "todo" ? <span className="h-[2px] flex-1 bg-ember" /> : <span className="h-[2px] flex-1 bg-line-warm" />}
                    </div>
                    <p
                      className={cn(
                        "mt-2 font-mono text-[8.5px] uppercase tracking-[0.08em] sm:text-[11px]",
                        stage.state === "current" ? "text-ember" : stage.state === "done" ? "text-ink" : "text-ink-soft",
                      )}
                    >
                      {SHORT_STAGE[stage.label] ?? stage.label}
                    </p>
                    {stage.at ? (
                      <p className="font-mono text-[8.5px] text-ink-soft sm:text-[11px]">{dateShort(stage.at)}</p>
                    ) : null}
                  </li>
                ))}
              </ol>

              <p className="mt-4 font-mono text-[9.5px] uppercase tracking-[0.14em] text-ink-soft">
                Placed {dateShort(focus.placedAt)} · {relative(focus.placedAt)}
              </p>

              <div className="mt-4 flex flex-wrap gap-2">
                <Link
                  href={`/account/orders/${focus.id}`}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-[2px] rounded-tr-[8px] bg-ember px-3.5 py-2.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#1a1209] transition-colors hover:bg-[#cf5c12] sm:flex-none"
                >
                  <Truck width={15} height={15} /> Track this order
                </Link>
                <form action={reorderAction} className="flex-1 sm:flex-none">
                  <input type="hidden" name="orderId" value={focus.id} />
                  <button
                    type="submit"
                    className="w-full cursor-pointer rounded-[2px] border border-line-warm px-3.5 py-2.5 font-mono text-[10.5px] uppercase tracking-[0.14em] text-ink transition-colors hover:border-ink/40"
                  >
                    Buy again
                  </button>
                </form>
              </div>
            </div>

            <div className="border-t border-line-warm bg-[#1e1815] p-4 sm:p-5 lg:border-l lg:border-t-0 lg:p-6">
              <p className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-ink-soft">In this order</p>
              <ul className="mt-3 space-y-3">
                {focus.items.slice(0, 3).map((item) => (
                  <li key={`${item.productId}-${item.variant ?? ""}`} className="flex items-center gap-3">
                    <Plate seed={item.productId} src={assetUrl(item.image)} alt={item.title} className="h-11 w-11 shrink-0 rounded-[2px]" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] text-ink">{item.title}</span>
                      <span className="block font-mono text-[9.5px] uppercase tracking-[0.12em] text-ink-soft">
                        {item.merchantName} · Qty {item.qty}
                      </span>
                    </span>
                    <span className="font-mono text-[12px] tabular-nums text-ink">{money(item.price)}</span>
                  </li>
                ))}
              </ul>
              {defaultAddress ? (
                <p className="mt-4 border-t border-line-warm pt-3 font-mono text-[9.5px] uppercase tracking-[0.12em] text-ink-soft">
                  Ships to {defaultAddress.label} · {defaultAddress.city}, {defaultAddress.country}
                </p>
              ) : null}
            </div>
          </div>
        </section>
      ) : (
        <section className="rounded-[3px] border border-dashed border-line-warm bg-panel/60 px-6 py-12 text-center">
          <Package width={22} height={22} className="mx-auto text-ink-soft" />
          <p className="mt-3 font-display text-[17px] font-semibold text-ink">No orders yet</p>
          <p className="mx-auto mt-1.5 max-w-[44ch] text-[13px] leading-relaxed text-ink-soft">
            Anything you buy across the marketplace lands here, with tracking from every seller.
          </p>
          <Link
            href="/browse"
            className="mt-5 inline-flex items-center gap-2 rounded-[2px] bg-ink px-4 py-2.5 text-[13px] font-semibold text-[#26190a] transition-colors hover:bg-ember"
          >
            Start shopping <ArrowRight width={14} height={14} />
          </Link>
        </section>
      )}

      {/* ── stats ──────────────────────────────────────────────────── */}
      <section className="mt-3 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {[
          { href: "/account/orders", label: "Orders", value: String(stats.orderCount), sub: `${account.activeOrders} still open`, Icon: Package },
          { href: "/account/orders", label: "Lifetime spend", value: money(stats.spent, { cents: false }), sub: `Avg ${money(stats.averageOrder, { cents: false })}`, Icon: Wallet },
          { href: "/account/wishlist", label: "Saved", value: String(stats.wishlistCount), sub: "Kept for later", Icon: Heart },
          { href: "/account/reviews", label: "Reviews", value: String(stats.reviewCount), sub: "Written by you", Icon: Star },
        ].map((tile) => (
          <Link
            key={tile.label}
            href={tile.href}
            className="flex min-h-[78px] min-w-0 items-center gap-2.5 rounded-[2px] rounded-tr-[9px] border border-line-warm bg-panel p-2.5 transition-colors hover:border-ink/25 sm:min-h-[92px] sm:p-3.5"
          >
            <tile.Icon width={16} height={16} className="shrink-0 text-ember" />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-mono text-[11px] uppercase tracking-[0.12em] text-ink-soft sm:text-[9.5px] sm:tracking-[0.14em]">{tile.label}</span>
              <span className="mt-1 block truncate font-mono text-[17px] font-semibold leading-none tabular-nums text-ink sm:mt-2 sm:text-[21px]">{tile.value}</span>
              <span className="mt-1 hidden truncate font-mono text-[9.5px] uppercase tracking-[0.12em] text-ink-soft sm:block">{tile.sub}</span>
            </span>
          </Link>
        ))}
      </section>

      {/* ── followed stores ─────────────────────────────────────────── */}
      <section className="mt-7">
        <div className="flex items-end justify-between gap-3">
          <h2 className="font-display text-[17px] font-semibold text-ink sm:text-[19px]">
            Stores you follow
          </h2>
          <Link
            href="/account/following"
            className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.14em] text-ink-soft transition-colors hover:text-ember"
          >
            View all {account.follows.length} <ArrowRight width={13} height={13} />
          </Link>
        </div>

        {account.follows.length ? (
          <div className="mt-3 grid grid-cols-2 gap-2.5 rounded-[3px] border border-line-warm bg-panel p-3 sm:grid-cols-3 lg:gap-3 lg:p-4">
            {account.follows.slice(0, 3).map((slug) => (
              <Link
                key={slug}
                href={`/store/${slug}`}
                className="flex items-center gap-2.5 rounded-[2px] p-2 hover:bg-bone-soft transition-colors"
              >
                <span
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ink font-display text-[12px] font-bold text-lime"
                >
                  {slug.slice(0, 1).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[12.5px] font-medium text-ink">
                    {slug.split("-").map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(" ")}
                  </p>
                  <p className="truncate font-mono text-[11px] text-ink-soft">Followed seller</p>
                </div>
              </Link>
            ))}
            {account.follows.length > 3 ? (
              <Link
                href="/account/following"
                className="flex items-center justify-center gap-1.5 rounded-[2px] p-2 text-[12px] font-mono text-ink-soft hover:bg-bone-soft hover:text-ink"
              >
                See all {account.follows.length}
              </Link>
            ) : null}
          </div>
        ) : (
          <div className="mt-3 rounded-[3px] border border-dashed border-line-warm bg-panel p-6 text-center sm:p-8">
            <Store width={20} height={20} className="mx-auto text-ink-soft" />
            <p className="mt-2.5 font-display text-[14px] font-semibold text-ink">
              You are not following any stores yet
            </p>
            <p className="mx-auto mt-1.5 max-w-[44ch] text-[13px] leading-relaxed text-ink-soft">
              Follow sellers you love and see their newest products here.
            </p>
            <Link
              href="/stores"
              className="mt-4 inline-flex items-center gap-2 rounded-[2px] bg-ink px-4 py-2 text-[12.5px] font-medium text-[#26190a] transition-colors hover:bg-ember"
            >
              Find stores to follow <ArrowRight width={13} height={13} />
            </Link>
          </div>
        )}
      </section>

      {/* ── recent orders ──────────────────────────────────────────── */}
      <section className="mt-7">
        <div className="flex items-end justify-between gap-3">
          <h2 className="font-display text-[17px] font-semibold text-ink sm:text-[19px]">Recent orders</h2>
          <Link
            href="/account/orders"
            className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.14em] text-ink-soft transition-colors hover:text-ember"
          >
            View all {stats.orderCount} <ArrowRight width={13} height={13} />
          </Link>
        </div>

        {recent.length ? (
          <ul className="mt-3 divide-y divide-line-warm overflow-hidden rounded-[3px] border border-line-warm bg-panel">
            {recent.map((order) => (
              <li key={order.id}>
                <details className="group">
                  <summary className="flex cursor-pointer list-none items-center gap-3 p-3.5 transition-colors hover:bg-bone-soft/60 lg:p-4 [&::-webkit-details-marker]:hidden">
                    <Plate seed={order.items[0]?.productId ?? order.id} src={assetUrl(order.items[0]?.image)} alt={order.items[0]?.title ?? ""} className="hidden h-11 w-11 shrink-0 rounded-[2px] sm:block" />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[12px] font-semibold text-ink">{order.number}</span>
                        <Pill tone={statusTone(order.fulfillment)}>{statusLabel(order.fulfillment)}</Pill>
                      </span>
                      <span className="mt-0.5 block truncate text-[12.5px] text-ink-soft">
                        {itemsSummary(order)} · {dateShort(order.placedAt)}
                      </span>
                    </span>
                    <span className="font-mono text-[12.5px] font-semibold tabular-nums text-ink">{money(order.total)}</span>
                    <ArrowRight
                      width={16}
                      height={16}
                      className="shrink-0 text-ink-soft transition-transform group-open:rotate-90"
                    />
                  </summary>

                  <div className="border-t border-line-warm bg-bone-soft/40 p-3.5 lg:p-4">
                    <ul className="space-y-2">
                      {order.items.map((item) => (
                        <li
                          key={`${item.productId}-${item.variant ?? ""}`}
                          className="flex items-center justify-between gap-3 text-[12.5px] text-ink-soft"
                        >
                          <span className="truncate">
                            {item.title}
                            {item.variant ? ` · ${item.variant}` : ""} · Qty {item.qty}
                          </span>
                          <span className="font-mono tabular-nums text-ink">{money(item.price * item.qty)}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line-warm pt-3 font-mono text-[9.5px] uppercase tracking-[0.12em] text-ink-soft">
                      <span>{order.carrier && order.tracking ? `${order.carrier} · ${order.tracking}` : "Tracking appears when dispatched"}</span>
                      <span>{order.merchantIds.length} seller{order.merchantIds.length === 1 ? "" : "s"}</span>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Link
                        href={`/account/orders/${order.id}`}
                        className="rounded-[2px] bg-ink px-3 py-2 font-mono text-[11px] uppercase tracking-[0.14em] text-[#26190a] transition-colors hover:bg-ember"
                      >
                        Order details
                      </Link>
                      <form action={reorderAction}>
                        <input type="hidden" name="orderId" value={order.id} />
                        <button
                          type="submit"
                          className="cursor-pointer rounded-[2px] border border-ink/20 bg-panel px-3 py-2 font-mono text-[11px] uppercase tracking-[0.14em] text-ink-soft transition-colors hover:border-ink/40 hover:text-ink"
                        >
                          Buy again
                        </button>
                      </form>
                    </div>
                  </div>
                </details>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 rounded-[3px] border border-dashed border-line-warm px-6 py-9 text-center text-[13.5px] text-ink-soft">
            No orders yet — anything you buy lands here with tracking.
          </p>
        )}
      </section>

      {/* ── saved + buy again ──────────────────────────────────────── */}
      <div className="mt-7 lg:grid lg:grid-cols-[1.45fr_1fr] lg:gap-6">
        <section className="min-w-0">
          <div className="flex items-end justify-between gap-3">
            <h2 className="font-display text-[17px] font-semibold text-ink sm:text-[19px]">Saved items</h2>
            <Link
              href="/account/wishlist"
              className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.14em] text-ink-soft transition-colors hover:text-ember"
            >
              All {stats.wishlistCount} <ArrowRight width={13} height={13} />
            </Link>
          </div>
          {wishlist.length ? (
            <div className="mt-3">
              <ProductRail products={wishlist.slice(0, 4)} savedIds={savedIds} />
            </div>
          ) : (
            <p className="mt-3 rounded-[3px] border border-dashed border-line-warm px-6 py-9 text-center text-[13.5px] text-ink-soft">
              Nothing saved yet — tap the heart on any product to keep it here.
            </p>
          )}
        </section>

        <section className="mt-7 min-w-0 lg:mt-0">
          <div className="flex items-end justify-between gap-3">
            <h2 className="font-display text-[17px] font-semibold text-ink sm:text-[19px]">Buy again</h2>
            <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-ink-soft">From recent orders</span>
          </div>
          {buyAgain.length ? (
            <ul className="mt-3 divide-y divide-line-warm overflow-hidden rounded-[3px] border border-line-warm bg-panel">
              {buyAgain.map(({ order, item }) => (
                <li key={order.id} className="flex items-center gap-3 p-3">
                  <Plate seed={item.productId} src={assetUrl(item.image)} alt={item.title} className="h-10 w-10 shrink-0 rounded-[2px]" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12.5px] font-medium text-ink">{item.title}</span>
                    <span className="block font-mono text-[9.5px] uppercase tracking-[0.1em] text-ink-soft">
                      {order.number} · {dateShort(order.placedAt)}
                    </span>
                  </span>
                  <span className="font-mono text-[12px] font-semibold tabular-nums text-ink">{money(item.price)}</span>
                  <form action={reorderAction}>
                    <input type="hidden" name="orderId" value={order.id} />
                    <button
                      type="submit"
                      aria-label={`Buy ${item.title} again`}
                      className="grid h-8 w-8 cursor-pointer place-items-center rounded-[2px] bg-ink text-[#26190a] transition-colors hover:bg-ember"
                    >
                      <RotateCcw width={14} height={14} />
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 rounded-[3px] border border-dashed border-line-warm px-6 py-9 text-center text-[13.5px] text-ink-soft">
              Your reorder shortcuts appear here after your first purchase.
            </p>
          )}
        </section>
      </div>

      {/* ── delivery and payment strip ─────────────────────────────── */}
      <section className="mt-7 overflow-hidden rounded-[3px] border border-line-warm bg-panel">
        <div className="grid divide-y divide-line-warm lg:grid-cols-3 lg:divide-x lg:divide-y-0">
          <div className="flex items-start gap-3 p-3.5">
            <Truck width={16} height={16} className="mt-0.5 shrink-0 text-ember" />
            <div className="min-w-0 flex-1">
              <p className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-ink-soft">
                Ships to{defaultAddress ? ` · ${defaultAddress.label}` : ""}
              </p>
              <p className="mt-1 truncate text-[12.5px] text-ink">
                {defaultAddress
                  ? `${defaultAddress.line1}, ${defaultAddress.city}, ${defaultAddress.country}`
                  : "No address saved yet"}
              </p>
            </div>
            <Link href="/account/addresses" className="shrink-0 font-mono text-[11px] uppercase tracking-[0.14em] text-ember">
              {defaultAddress ? "Change" : "Add"}
            </Link>
          </div>

          <div className="flex items-start gap-3 p-3.5">
            <CreditCard width={16} height={16} className="mt-0.5 shrink-0 text-ember" />
            <div className="min-w-0 flex-1">
              <p className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-ink-soft">Payment</p>
              <p className="mt-1 truncate text-[12.5px] text-ink">
                {shipping?.paymentMethods?.[0]
                  ? `${shipping.paymentMethods[0].label} · ${shipping.paymentMethods[0].detail}`
                  : "Card saved at checkout"}
              </p>
            </div>
            <Link href="/account/preferences" className="shrink-0 font-mono text-[11px] uppercase tracking-[0.14em] text-ember">
              Change
            </Link>
          </div>

          <div className="flex items-start gap-3 p-3.5">
            <RotateCcw width={16} height={16} className="mt-0.5 shrink-0 text-ember" />
            <div className="min-w-0 flex-1">
              <p className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-ink-soft">Returns</p>
              <p className="mt-1 truncate text-[12.5px] text-ink">
                30 days
                {shipping && shipping.freeShippingOver > 0
                  ? ` · free over ${money(shipping.freeShippingOver, { cents: false })}`
                  : ""}
              </p>
            </div>
            <Link href="/returns" className="shrink-0 font-mono text-[11px] uppercase tracking-[0.14em] text-ember">
              Details
            </Link>
          </div>
        </div>
      </section>

      <p className="mt-5 font-mono text-[9.5px] uppercase tracking-[0.14em] text-ink-soft">
        <Eyebrow className="sr-only">Account note</Eyebrow>
        {user.name} · customer since {dateShort(stats.since)} · one checkout on every store
      </p>
    </AccountShell>
  );
}
