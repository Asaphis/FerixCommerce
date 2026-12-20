"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  ChevronRight,
  Heart,
  HelpCircle,
  Info,
  LayoutGrid,
  LogOut,
  MapPin,
  Menu,
  Package,
  Search,
  Settings,
  Star,
  Store,
  X,
} from "lucide-react";
import type { AccountUser, Category } from "@/lib/api";
import { signOutAction } from "@/lib/actions";

/**
 * The Menu button, and the sheet it opens.
 *
 * The sheet rises from the bottom edge rather than sliding in from the left.
 * The page already navigates from the bottom — the pill bar lives down there —
 * so a left drawer gave the shopper two navigation surfaces on opposite edges,
 * one of them at the hardest point to reach with a thumb.
 *
 * The trigger has not moved: same place in the header bar, same size, same icon.
 *
 * It carries everything the drawer carried — the account card, search, every
 * department, the seven account shortcuts and the five shopping links — because
 * this is the only menu a phone gets.
 */

const ACCOUNT_LINKS = [
  { href: "/account", label: "Overview", Icon: LayoutGrid },
  { href: "/account/orders", label: "Orders", Icon: Package },
  { href: "/account/wishlist", label: "Wishlist", Icon: Heart },
  { href: "/account/addresses", label: "Addresses", Icon: MapPin },
  { href: "/account/reviews", label: "Reviews", Icon: Star },
  { href: "/account/notifications", label: "Notifications", Icon: Bell },
  { href: "/account/preferences", label: "Preferences", Icon: Settings },
];

const INFO_LINKS = [
  { href: "/stores", label: "All stores", Icon: Store },
  { href: "/collections", label: "Collections", Icon: LayoutGrid },
  { href: "/help", label: "Help centre", Icon: HelpCircle },
  { href: "/about", label: "About Ferixas", Icon: Info },
  { href: "/track-order", label: "Track an order", Icon: Package },
];

export function FerixMobileMenu({ categories, user }: { categories: Category[]; user: AccountUser | null }) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const pathname = usePathname();

  // The header is a containing block for `position: fixed`, so the sheet is
  // portalled to <body> to escape it and cover the viewport.
  useEffect(() => setMounted(true), []);

  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    const previous = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    // The pill bar hides while the sheet is open: two navigation layers on screen
    // at once is what makes a menu feel like a web page rather than an app.
    document.documentElement.classList.add("fxb-sheet-open");
    return () => {
      window.removeEventListener("keydown", onKey);
      document.documentElement.style.overflow = previous;
      document.documentElement.classList.remove("fxb-sheet-open");
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open menu"
        aria-expanded={open}
        className="grid h-[38px] w-[38px] shrink-0 cursor-pointer place-items-center rounded-[12px] border border-line-warm bg-panel text-ink-soft transition-colors hover:border-ember/45 hover:text-ink lg:hidden"
      >
        <Menu width={20} height={20} />
      </button>

      {mounted && open
        ? createPortal(
            <div className="fxb-sheet-root lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setOpen(false)}
                className="fxb-sheet-scrim"
              />

              <div className="fxb-sheet">
                <div className="fxb-sheet-grab" aria-hidden="true">
                  <i />
                </div>

                <div className="fxb-sheet-head">
                  <b>Menu</b>
                  <button type="button" onClick={() => setOpen(false)} aria-label="Close menu" className="fxb-sheet-close">
                    <X width={18} height={18} />
                  </button>
                </div>

                <div className="fxb-sheet-body">
                  <div className="fxb-sheet-pad">
                    {user ? (
                      <Link href="/account" className="fxb-account-card">
                        <span className="fxb-avatar">{user.avatarInitials}</span>
                        <span style={{ flex: 1, minWidth: 0 }}>
                          <b>{user.name}</b>
                          <small>{user.email}</small>
                        </span>
                        <ChevronRight width={17} height={17} className="fxb-chev" />
                      </Link>
                    ) : (
                      <div className="fxb-signin">
                        <Link href="/login" className="fxb-btn">
                          Sign in
                        </Link>
                        <Link href="/register" className="fxb-btn fxb-ghost">
                          Create account
                        </Link>
                      </div>
                    )}
                  </div>

                  <form action="/search" className="fxb-sheet-pad" style={{ paddingTop: 0, paddingBottom: 4 }}>
                    <label className="fxb-search" style={{ maxWidth: "none", margin: 0, width: "100%" }}>
                      <Search width={15} height={15} style={{ flex: "0 0 auto", color: "var(--fxb-muted)" }} />
                      <span className="fxb-sr">Search products, stores and categories</span>
                      <input type="search" name="q" placeholder="Search products, stores and categories" />
                    </label>
                  </form>

                  {/* Departments are chips, not six rows: the whole group is
                      one line of the sheet instead of a third of the screen. */}
                  <div className="fxb-sheet-block">
                    <p className="fxb-glabel">Departments</p>
                    <div className="fxb-chipwrap">
                      <Link href="/departments" className="fxb-chip fxb-on">
                        All
                      </Link>
                      {categories
                        .filter((category) => category.showInNav !== false)
                        .map((category) => (
                          <Link key={category.slug} href={`/category/${category.slug}`} className="fxb-chip">
                            {category.name}
                          </Link>
                        ))}
                    </div>
                  </div>

                  {/* Account shortcuts are tiles in a grid, so seven destinations
                      cost three short lines rather than seven full-width rows. */}
                  <div className="fxb-sheet-block">
                    <p className="fxb-glabel">Your account</p>
                    <div className="fxb-tiles">
                      {ACCOUNT_LINKS.map(({ href, label, Icon }) => (
                        <Link
                          key={href}
                          href={user ? href : `/login?return=${encodeURIComponent(href)}`}
                          className="fxb-tile"
                        >
                          <Icon width={18} height={18} />
                          <span>{label}</span>
                        </Link>
                      ))}
                    </div>
                  </div>

                  <div className="fxb-sheet-block">
                    <p className="fxb-glabel">More</p>
                    <div className="fxb-tiles">
                      {INFO_LINKS.map(({ href, label, Icon }) => (
                        <Link key={href} href={href} className="fxb-tile">
                          <Icon width={18} height={18} />
                          <span>{label}</span>
                        </Link>
                      ))}
                    </div>
                  </div>

                  {user ? (
                    <form action={signOutAction} className="fxb-sheet-pad" style={{ paddingTop: 0 }}>
                      <button type="submit" className="fxb-signout">
                        <LogOut width={16} height={16} />
                        Sign out
                      </button>
                    </form>
                  ) : null}
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
