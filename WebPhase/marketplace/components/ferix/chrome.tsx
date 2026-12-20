import Link from "next/link";
import {
  ArrowRight,
  Heart,
  Instagram,
  Search,
  ShieldCheck,
  ShoppingBag,
  Store,
  Truck,
  Twitter,
  User2,
} from "lucide-react";
import type { AccountUser, Category } from "@/lib/api";
import { FerixMark } from "@/components/ferix/marks";
import { money } from "@/lib/format";
import { FerixMobileMenu } from "@/components/ferix/mobile-menu";

/**
 * Shared retail marketplace chrome.
 *
 * Everything here reads from the design tokens in `app/globals.css`, so the
 * header, the department rail and the footer all move together when the
 * palette changes. There is exactly ONE footer in the product: this component,
 * rendered once by `app/layout.tsx`. A page document may not add a second one.
 */

export function FerixHeader({
  user,
  cartCount,
  categories,
  freeShippingOver = 0,
}: {
  user: AccountUser | null;
  cartCount: number;
  categories: Category[];
  /** Owned by the backend; the strip prints it rather than inventing one. */
  freeShippingOver?: number;
}) {
  const departments = categories.filter((category) => category.showInNav !== false).slice(0, 8);

  return (
    <header className="sticky top-0 z-40">
      {/* Announcement strip. Deepest surface in the product, so the sticky bar
          below it reads as raised rather than as the top of the page. */}
      <div className="hidden bg-void lg:block">
        <div className="mx-auto flex h-9 max-w-[1360px] items-center gap-4 px-6">
          <span className="flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.16em] text-white/60">
            <span className="h-1.5 w-1.5 rounded-full bg-ember" />
            Independent sellers · approved listings
          </span>
          <span className="ml-auto flex items-center gap-5 font-mono text-[10.5px] uppercase tracking-[0.14em] text-white/45">
            {freeShippingOver > 0 ? (
              <span className="flex items-center gap-1.5">
                <Truck width={12} height={12} className="text-ember" /> Free delivery over {money(freeShippingOver, { cents: false })}
              </span>
            ) : null}
            <span className="flex items-center gap-1.5">
              <ShieldCheck width={12} height={12} className="text-ember" /> Buyer protection on every order
            </span>
          </span>
          <Link
            href="/stores"
            className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-white/70 transition-colors hover:text-ember"
          >
            Sell on Ferixas
          </Link>
        </div>
      </div>

      <div className="border-b border-line-warm bg-bone/92 backdrop-blur-xl">
        <div className="hidden lg:block">
          <div className="mx-auto flex h-[74px] max-w-[1360px] items-center gap-6 px-6">
            <Link href="/" className="flex shrink-0 items-center gap-2.5" aria-label="Ferixas home">
              <FerixMark className="h-9 w-9" />
              <span className="font-display text-[19px] font-extrabold tracking-[0.14em] text-ink">FERIXAS</span>
            </Link>

            <form action="/search" className="relative flex min-w-0 flex-1 items-center">
              <Search width={17} height={17} className="pointer-events-none absolute left-4 text-ink-soft" />
              <input
                type="search"
                name="q"
                placeholder="Search products, brands and stores"
                aria-label="Search products, brands and stores"
                className="h-11 w-full rounded-full border border-line-warm bg-panel pl-11 pr-14 text-[13px] text-ink outline-none transition-colors placeholder:text-ink-soft/70 focus:border-ember/70 focus:bg-panel-hi"
              />
              <button
                type="submit"
                aria-label="Submit search"
                className="absolute right-1 grid h-9 w-9 place-items-center rounded-full bg-ember text-bone transition-colors hover:bg-ember-soft"
              >
                <ArrowRight width={16} height={16} />
              </button>
            </form>

            <div className="flex shrink-0 items-center gap-0.5">
              <HeaderAction href="/stores" icon={<Store width={17} height={17} />} label="Stores" />
              <HeaderAction
                href={user ? "/account/wishlist" : "/login?return=/account/wishlist"}
                icon={<Heart width={17} height={17} />}
                label="Saved"
              />
              <HeaderAction
                href={user ? "/account" : "/login"}
                icon={<User2 width={17} height={17} />}
                label={user ? user.name.split(" ")[0] : "Account"}
              />
              <Link
                href="/cart"
                aria-label={`Cart, ${cartCount} item${cartCount === 1 ? "" : "s"}`}
                className="ml-2 inline-flex h-10 items-center gap-2 rounded-full bg-ember px-4 text-[12.5px] font-bold text-bone transition-colors hover:bg-ember-soft"
              >
                <ShoppingBag width={16} height={16} />
                Cart
                <span className="grid h-5 min-w-5 place-items-center rounded-full bg-bone/85 px-1.5 font-mono text-[11px] font-bold tabular-nums text-ember">
                  {cartCount > 99 ? "99+" : cartCount}
                </span>
              </Link>
            </div>
          </div>
        </div>

        {/* Mobile bar: menu, wordmark, cart. The search field sits underneath
            because on a phone it is the second most used control on the page. */}
        <div className="lg:hidden">
          <div className="mx-auto flex h-[56px] max-w-[1360px] items-center gap-2 px-3">
            <FerixMobileMenu categories={categories} user={user} />
            <Link href="/" className="flex shrink-0 items-center gap-2" aria-label="Ferixas home">
              <FerixMark className="h-7 w-7" />
              <span className="font-display text-[14px] font-extrabold tracking-[0.12em] text-ink">FERIXAS</span>
            </Link>
            <Link
              href="/cart"
              aria-label={`Cart, ${cartCount} item${cartCount === 1 ? "" : "s"}`}
              className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-full bg-ember px-3 font-mono text-[11px] font-bold text-bone"
            >
              <ShoppingBag width={15} height={15} />
              {cartCount > 99 ? "99+" : cartCount}
            </Link>
          </div>
          <form action="/search" className="mx-auto max-w-[1360px] px-3 pb-2.5">
            <label className="relative block">
              <Search width={15} height={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-soft" />
              <input
                type="search"
                name="q"
                placeholder="Search products, brands and stores"
                aria-label="Search products, brands and stores"
                className="h-10 w-full rounded-full border border-line-warm bg-panel pl-9 pr-3 text-[12px] text-ink outline-none transition-colors placeholder:text-ink-soft/70 focus:border-ember/70"
              />
            </label>
          </form>
        </div>

        {/* Department rail — the "explore" entry point from every page. */}
        <nav aria-label="Departments" className="hidden border-t border-line-warm bg-panel/60 lg:block">
          <div className="no-scrollbar mx-auto flex max-w-[1360px] items-center gap-1 overflow-x-auto px-6 py-2">
            <Link
              href="/departments"
              className="shrink-0 rounded-full bg-ember px-3.5 py-1.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] text-bone transition-colors hover:bg-ember-soft"
            >
              All departments
            </Link>
            {departments.map((category) => (
              <Link
                key={category.slug}
                href={`/category/${category.slug}`}
                className="shrink-0 rounded-full px-3 py-1.5 text-[11.5px] font-semibold text-ink-soft transition-colors hover:bg-panel-hi hover:text-ink"
              >
                {category.name}
              </Link>
            ))}
            <Link
              href="/collections"
              className="ml-auto shrink-0 rounded-full px-3 py-1.5 text-[11.5px] font-semibold text-ink-soft transition-colors hover:text-ember"
            >
              Collections
            </Link>
            <Link
              href="/browse?sort=new"
              className="shrink-0 rounded-full px-3 py-1.5 text-[11.5px] font-semibold text-ink-soft transition-colors hover:text-ember"
            >
              New arrivals
            </Link>
          </div>
        </nav>
      </div>
    </header>
  );
}

function HeaderAction({ href, icon, label }: { href: string; icon: React.ReactNode; label: string }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-2.5 font-mono text-[10.5px] uppercase tracking-[0.1em] text-ink-soft transition-colors hover:bg-panel hover:text-ink"
    >
      {icon}
      <span className="max-w-[9ch] truncate">{label}</span>
    </Link>
  );
}

/**
 * The one and only footer.
 *
 * Rendered by the root layout, never by a page document. When a CMS page also
 * carried a `footer` section the product showed two, so the seeded documents no
 * longer publish one and the listing renderer drops any it is handed.
 */
export function FerixFooter({ freeShippingOver = 0 }: { freeShippingOver?: number }) {
  return (
    <footer className="mt-20 border-t border-line-warm bg-void">
      <div className="mx-auto max-w-[1360px] px-4 pt-14 pb-8 lg:px-6">
        <div className="grid grid-cols-1 gap-10 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <div className="flex items-center gap-2.5">
              <FerixMark className="h-8 w-8" />
              <span className="font-display text-[16px] font-extrabold tracking-[0.16em] text-ink">FERIXAS</span>
            </div>
            <p className="mt-4 max-w-[36ch] text-[13px] leading-relaxed text-ink-soft">
              Independent sellers, approved listings, one marketplace. Seller websites stay separate from the
              profiles shoppers see here — one cart, one checkout, one order history.
            </p>
            <div className="mt-5 flex gap-2">
              {[Twitter, Instagram].map((Icon, index) => (
                <span
                  key={index}
                  className="grid h-9 w-9 place-items-center rounded-full border border-line-warm text-ink-soft transition-colors hover:border-ember/50 hover:text-ember"
                >
                  <Icon width={14} height={14} />
                </span>
              ))}
            </div>
          </div>

          <FooterColumn
            title="Shop"
            links={[
              { label: "All departments", href: "/browse" },
              { label: "Departments", href: "/departments" },
              { label: "Merchant stores", href: "/stores" },
              { label: "Collections", href: "/collections" },
              { label: "Brands", href: "/brands" },
              { label: "New arrivals", href: "/browse?sort=new" },
              { label: "Best selling", href: "/browse?sort=best" },
            ]}
          />

          <FooterColumn
            title="Your account"
            links={[
              { label: "Sign in", href: "/login" },
              { label: "Create an account", href: "/register" },
              { label: "Orders", href: "/account/orders" },
              { label: "Wishlist", href: "/account/wishlist" },
              { label: "Addresses", href: "/account/addresses" },
              { label: "Track an order", href: "/track-order" },
            ]}
          />

          <div>
            <p className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-ink-soft/80">Support</p>
            <ul className="mt-4 space-y-2.5">
              {[
                { label: "Help centre", href: "/help" },
                { label: "FAQ", href: "/faq" },
                { label: "Contact us", href: "/contact" },
                { label: "Returns", href: "/returns" },
                { label: "Shipping policy", href: "/shipping-policy" },
              ].map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="text-[13px] text-ink transition-colors hover:text-ember">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>

            <div className="mt-6 space-y-2.5">
              {[
                ...(freeShippingOver > 0
                  ? [{ icon: Truck, title: `Free delivery over ${money(freeShippingOver, { cents: false })}` }]
                  : []),
                { icon: ShieldCheck, title: "Protected payments" },
                { icon: Heart, title: "30-day returns" },
              ].map((item) => (
                <p key={item.title} className="flex items-center gap-2 text-[12px] text-ink-soft">
                  <item.icon width={14} height={14} className="shrink-0 text-ember" />
                  {item.title}
                </p>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-line-warm pt-6">
          <p className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-ink-soft/80">
            © {new Date().getFullYear()} Ferixas Commerce
          </p>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {[
              { label: "About", href: "/about" },
              { label: "Terms", href: "/terms" },
              { label: "Privacy", href: "/privacy" },
            ].map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-ink-soft/80 transition-colors hover:text-ember"
              >
                {link.label}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
}

function FooterColumn({ title, links }: { title: string; links: { label: string; href: string }[] }) {
  return (
    <div>
      <p className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-ink-soft/80">{title}</p>
      <ul className="mt-4 space-y-2.5">
        {links.map((link) => (
          <li key={link.href + link.label}>
            <Link href={link.href} className="text-[13px] text-ink transition-colors hover:text-ember">
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
