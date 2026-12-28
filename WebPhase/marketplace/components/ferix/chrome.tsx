import Link from "next/link";
import { Search, ShoppingBag, UserRound } from "lucide-react";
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
  menuCounts,
  freeShippingOver = 0,
}: {
  user: AccountUser | null;
  cartCount: number;
  categories: Category[];
  menuCounts?: { departments: number; stores: number; brands: number; collections: number };
  /** Owned by the backend; the strip prints it rather than inventing one. */
  freeShippingOver?: number;
}) {
  return (
    <header className="fxb-header">
      <div className="fxb-bar">
        <Link href="/" className="fxb-logo" aria-label="Ferixas home">
          <span className="fxb-mark">F</span>
          <span className="fxb-word">Ferixas</span>
        </Link>

        <form action="/search" className="fxb-search" style={{ display: "flex" }}>
          <Search width={15} height={15} style={{ flex: "0 0 auto", color: "var(--fxb-muted)" }} />
          <span className="fxb-sr">Search products, brands and stores</span>
          <input type="search" name="q" placeholder="Search products, brands, stores" />
        </form>

        {/* Cart, then the menu: the menu is the last thing on the right where a
            thumb expects it, and the wishlist icon is gone from the bar because
            Saved is already a destination in the bottom pill. */}
        <Link
          href="/cart"
          className="fxb-ico"
          aria-label={`Cart, ${cartCount} item${cartCount === 1 ? "" : "s"}`}
          title={`Cart, ${cartCount} item${cartCount === 1 ? "" : "s"}`}
        >
          <ShoppingBag width={16} height={16} />
          <span className="fxb-n">{cartCount > 99 ? "99+" : cartCount}</span>
        </Link>

        {/* The menu below is the phone's navigation and is hidden from lg up. Without
            this the header had no way into an account on a desktop at all. */}
        <Link
          href={user ? "/account" : "/login"}
          className="fxb-ico hidden lg:grid"
          aria-label={user ? "Your account" : "Sign in"}
          title={user ? "Your account" : "Sign in"}
        >
          <UserRound width={16} height={16} />
        </Link>

        <FerixMobileMenu categories={categories} counts={menuCounts} user={user} />
      </div>
    </header>
  );
}

/**
 * The one and only footer.
 *
 * Rendered by the root layout, never by a page document. When a CMS page also
 * carried a `footer` section the product showed two, so the seeded documents no
 * longer publish one and the listing renderer drops any it is handed.
 */
export function FerixFooter({ freeShippingOver = 0, signedIn = false }: { freeShippingOver?: number; signedIn?: boolean }) {
  return (
    <footer className="fxb-footer">
      <Link href="/" className="fxb-logo" style={{ marginBottom: 12 }}>
        <span className="fxb-mark">F</span>
        Ferixas
      </Link>
      <p className="fxb-fnote">
        A marketplace of the platform's own catalogue and verified independent stores. Every listing shows
        who sells it{freeShippingOver > 0 ? `, and delivery is free over ${money(freeShippingOver, { cents: false })}` : ""}.
      </p>
      <div className="fxb-fgrid" style={{ marginTop: 18 }}>
        <div>
          <h4>Shop</h4>
          <Link href="/browse">Explore everything</Link>
          <Link href="/stores">Stores</Link>
          <Link href="/browse">New arrivals</Link>
        </div>
        <div>
          <h4>Help</h4>
          <Link href="/help">Help centre</Link>
          <Link href="/returns">Returns</Link>
          <Link href="/shipping-policy">Shipping</Link>
          <Link href="/faq">FAQ</Link>
        </div>
        <div>
          <h4>Company</h4>
          <Link href="/about">About</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
          <Link href="/contact">Contact</Link>
        </div>
        <div>
          <h4>Account</h4>
          {signedIn ? (
            <>
              <Link href="/account">Your account</Link>
              <Link href="/account/orders">Orders</Link>
              <Link href="/account/wishlist">Wishlist</Link>
              <Link href="/track-order">Track order</Link>
            </>
          ) : (
            <>
              <Link href="/login">Sign in</Link>
              <Link href="/register">Create an account</Link>
              <Link href="/track-order">Track an order</Link>
              <Link href="/help">Get help</Link>
            </>
          )}
        </div>
      </div>
      <p className="fxb-fnote" style={{ marginTop: 22, fontSize: 11 }}>© {new Date().getFullYear()} Ferixas Commerce</p>
    </footer>
  );
}
