import Link from "next/link";
import {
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
    <>
      {/* One sticky bar, exactly like the approved board: amber tile, search pill,
          icon squares with an amber counter. No announcement strip stacked above
          it and no second navigation row inside it — those made the top of every
          page 150px of chrome before any product appeared. */}
      <header className="sticky top-0 z-40 border-b border-line-warm bg-bone">
        <div className="mx-auto flex h-[68px] max-w-[1440px] items-center gap-2.5 px-3 sm:px-4 lg:h-[76px] lg:gap-3 lg:px-6">
          <FerixMobileMenu categories={categories} user={user} />
          <Link href="/" className="flex shrink-0 items-center gap-2" aria-label="Ferixas home">
            <FerixMark className="h-[30px] w-[30px] lg:h-[34px] lg:w-[34px]" />
            <span className="hidden font-display text-[17px] font-extrabold tracking-[-0.01em] text-ink sm:inline lg:text-[20px]">
              Ferixas
            </span>
          </Link>

          <form action="/search" className="hidden min-w-0 flex-1 items-center sm:flex">
            <label className="relative flex h-[42px] w-full items-center gap-2 rounded-[12px] border border-line-warm bg-panel px-3 transition-colors focus-within:border-ember/70">
              <Search width={16} height={16} className="pointer-events-none shrink-0 text-ink-soft" />
              <span className="sr-only">Search products, brands and stores</span>
              <input
                type="search"
                name="q"
                placeholder="Search products, brands, stores"
                className="h-full w-full bg-transparent text-[13.5px] text-ink outline-none placeholder:text-ink-soft"
              />
            </label>
          </form>

          <div className="ml-auto flex shrink-0 items-center gap-2">
            <span className="hidden items-center gap-2 sm:flex">
              <IconSquare href="/stores" label="Stores">
                <Store width={17} height={17} />
              </IconSquare>
              <IconSquare
                href={user ? "/account/wishlist" : "/login?return=/account/wishlist"}
                label="Saved"
              >
                <Heart width={17} height={17} />
              </IconSquare>
              <IconSquare href={user ? "/account" : "/login"} label={user ? user.name.split(" ")[0] : "Account"}>
                <User2 width={17} height={17} />
              </IconSquare>
            </span>
            <IconSquare href="/cart" label={`Cart, ${cartCount} item${cartCount === 1 ? "" : "s"}`} count={cartCount}>
              <ShoppingBag width={17} height={17} />
            </IconSquare>
          </div>
        </div>

        <form action="/search" className="mx-auto max-w-[1440px] px-3 pb-2.5 sm:hidden">
          <label className="relative flex h-[40px] items-center gap-2 rounded-[12px] border border-line-warm bg-panel px-3">
            <Search width={15} height={15} className="pointer-events-none shrink-0 text-ink-soft" />
            <span className="sr-only">Search products, brands and stores</span>
            <input
              type="search"
              name="q"
              placeholder="Search products, brands, stores"
              className="h-full w-full bg-transparent text-[13px] text-ink outline-none placeholder:text-ink-soft"
            />
          </label>
        </form>
      </header>

      {/* Departments scroll away with the page, the way the board draws them:
          a horizontal strip of capsules, the active one filled amber. */}
      <nav aria-label="Departments" className="border-b border-line-warm bg-bone">
        <div className="no-scrollbar mx-auto flex max-w-[1440px] items-center gap-2 overflow-x-auto px-3 py-3 sm:px-4 lg:px-6">
          <Link
            href="/departments"
            className="shrink-0 rounded-full bg-ember px-3.5 py-[9px] text-[12.5px] font-extrabold text-bone"
          >
            All departments
          </Link>
          {departments.map((category) => (
            <Link
              key={category.slug}
              href={`/category/${category.slug}`}
              className="shrink-0 whitespace-nowrap rounded-full border border-line-warm bg-panel px-3.5 py-[9px] text-[12.5px] font-semibold text-ink-soft transition-colors hover:border-ember/45 hover:text-ink"
            >
              {category.name}
            </Link>
          ))}
          <Link
            href="/collections"
            className="shrink-0 whitespace-nowrap rounded-full border border-line-warm bg-panel px-3.5 py-[9px] text-[12.5px] font-semibold text-ink-soft transition-colors hover:border-ember/45 hover:text-ink"
          >
            Collections
          </Link>
          <Link
            href="/browse?sort=new"
            className="shrink-0 whitespace-nowrap rounded-full border border-line-warm bg-panel px-3.5 py-[9px] text-[12.5px] font-semibold text-ink-soft transition-colors hover:border-ember/45 hover:text-ink"
          >
            New arrivals
          </Link>
          {freeShippingOver > 0 ? (
            <span className="ml-auto hidden shrink-0 items-center gap-1.5 whitespace-nowrap pl-3 font-mono text-[10.5px] uppercase tracking-[0.12em] text-ink-soft/80 xl:flex">
              <Truck width={12} height={12} className="text-ember" />
              Free delivery over {money(freeShippingOver, { cents: false })}
            </span>
          ) : null}
        </div>
      </nav>
    </>
  );
}

/** The 38px square the board uses for every header action. */
function IconSquare({
  href,
  label,
  count,
  children,
}: {
  href: string;
  label: string;
  count?: number;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-label={label}
      title={label}
      className="relative grid h-[38px] w-[38px] shrink-0 place-items-center rounded-[12px] border border-line-warm bg-panel text-ink-soft transition-colors hover:border-ember/45 hover:text-ink"
    >
      {children}
      {count ? (
        <span className="absolute -right-1.5 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-ember px-1 font-mono text-[10px] font-black tabular-nums text-bone">
          {count > 99 ? "99+" : count}
        </span>
      ) : null}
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
