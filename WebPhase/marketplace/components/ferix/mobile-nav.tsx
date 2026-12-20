"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Compass, Heart, Home, ShoppingBag, Store } from "lucide-react";

/**
 * The mobile bottom navigation.
 *
 * Below 1024px this is the only navigation the shopper needs: the header keeps
 * the logo and search, and the destinations live here in the thumb zone.
 *
 * It is a floating pill, inset from both edges, with the active destination as a
 * filled capsule - not a bar welded to the bottom of the screen.
 * It is deliberately five destinations — Home, Explore, Wishlist, Cart, Stores —
 * and it disappears on focused flows (checkout, sign-in) where the shopper
 * should not be pulled away mid-task.
 *
 * Account is not one of them: the header already carries it, so repeating it
 * here spent a thumb-zone slot on a duplicate. Stores took that slot.
 *
 * The spacer above the bar is rendered in normal flow so page content can never
 * end up underneath it, and `env(safe-area-inset-bottom)` keeps the labels clear
 * of the iPhone home indicator.
 */

type Item = {
  href: string;
  label: string;
  Icon: typeof Home;
  badge?: number;
  match: (pathname: string) => boolean;
};

export function FerixMobileNav({ cartCount }: { cartCount: number }) {
  const pathname = usePathname();

  const focused = ["/checkout", "/login", "/register", "/forgot-password", "/reset-password", "/verify"];
  if (focused.some((route) => pathname.startsWith(route))) return null;

  const items: Item[] = [
    { href: "/", label: "Home", Icon: Home, match: (p) => p === "/" },
    { href: "/browse", label: "Explore", Icon: Compass, match: (p) => p.startsWith("/browse") || p.startsWith("/search") || p.startsWith("/category") || p.startsWith("/collection") },
    { href: "/account/wishlist", label: "Saved", Icon: Heart, match: (p) => p.startsWith("/account/wishlist") },
    { href: "/cart", label: "Cart", Icon: ShoppingBag, badge: cartCount, match: (p) => p.startsWith("/cart") },
    {
      href: "/stores",
      label: "Stores",
      Icon: Store,
      match: (p) => p === "/stores" || p.startsWith("/store/"),
    },
  ];

  return (
    <>
      {/* The pill floats, so the page needs clearance rather than a bar to sit
          behind: this spacer is in normal flow and the nav is fixed over it. */}
      <div aria-hidden="true" className="fxb-navspace" />

      <div className="fxb-navwrap" style={{ paddingBottom: "max(14px, env(safe-area-inset-bottom))" }}>
        <nav aria-label="Primary" className="fxb-pill-nav">
          {items.map(({ href, label, Icon, badge, match }) => {
            const active = match(pathname);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={active ? "on" : undefined}
              >
                <Icon width={19} height={19} strokeWidth={active ? 2.4 : 2} />
                <span>{label}</span>
                {badge ? <i className="fxb-pill-badge">{badge > 99 ? "99+" : badge}</i> : null}
              </Link>
            );
          })}
        </nav>
      </div>
    </>
  );
}
