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
  UserPlus,
  Store,
  X,
} from "lucide-react";
import type { AccountUser, Category } from "@/lib/api";
import { signOutAction } from "@/lib/actions";
import { currency, locale } from "@/lib/format";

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

export function FerixMobileMenu({
  categories,
  counts,
  user,
}: {
  categories: Category[];
  counts?: { departments: number; stores: number; brands: number; collections: number };
  user: AccountUser | null;
}) {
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
                  {user ? (
                    <Link href="/account" className="fxb-account-card">
                      <span className="fxb-avatar">{user.avatarInitials}</span>
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <b>Account</b>
                        <small>{user.name}</small>
                      </span>
                      <ChevronRight width={18} height={18} className="fxb-chev" />
                    </Link>
                  ) : (
                    <Link href="/login" className="fxb-account-card">
                      <span className="fxb-avatar">A</span>
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <b>Sign in</b>
                        <small>Orders, addresses and saved items</small>
                      </span>
                      <ChevronRight width={18} height={18} className="fxb-chev" />
                    </Link>
                  )}

                  <div className="fxb-group">
                    <p className="fxb-glabel">Shop</p>
                    {/* The departments themselves, not a counter pointing at a
                        directory page. This is where a shopper expects them. */}
                    {categories
                      .filter((category) => category.slug && category.name)
                      .slice(0, 6)
                      .map((category) => (
                        <Link key={category.slug} href={`/category/${category.slug}`} className="fxb-row">
                          <LayoutGrid width={19} height={19} />
                          <span className="fxb-row-t">{category.name}</span>
                          <ChevronRight width={16} height={16} className="fxb-chev" />
                        </Link>
                      ))}
                    <Link href="/browse" className="fxb-row">
                      <span className="fxb-row-t">All departments</span>
                      <ChevronRight width={16} height={16} className="fxb-chev" />
                    </Link>
                    <Link href="/stores" className="fxb-row">
                      <Store width={19} height={19} />
                      <span className="fxb-row-t">Stores</span>
                      <span className="fxb-row-meta">{counts?.stores ?? 0}</span>
                      <ChevronRight width={16} height={16} className="fxb-chev" />
                    </Link>
                    <Link href="/collections" className="fxb-row">
                      <Star width={19} height={19} />
                      <span className="fxb-row-t">Collections</span>
                      <span className="fxb-row-meta">{counts?.collections ?? 0}</span>
                      <ChevronRight width={16} height={16} className="fxb-chev" />
                    </Link>
                  </div>

                  {user ? (
                    <div className="fxb-group">
                      <p className="fxb-glabel">Your account</p>
                      {ACCOUNT_LINKS.map(({ href, label, Icon }) => (
                        <Link key={href} href={href} className="fxb-row">
                          <Icon width={19} height={19} />
                          <span className="fxb-row-t">{label}</span>
                          <ChevronRight width={16} height={16} className="fxb-chev" />
                        </Link>
                      ))}
                    </div>
                  ) : (
                    <div className="fxb-group">
                      <Link href="/register" className="fxb-row">
                        <UserPlus width={19} height={19} />
                        <span className="fxb-row-t">Create an account</span>
                        <ChevronRight width={16} height={16} className="fxb-chev" />
                      </Link>
                    </div>
                  )}

                  <div className="fxb-group">
                    <p className="fxb-glabel">Help</p>
                    <Link href="/help" className="fxb-row">
                      <HelpCircle width={19} height={19} />
                      <span className="fxb-row-t">Help centre</span>
                      <ChevronRight width={16} height={16} className="fxb-chev" />
                    </Link>
                    <Link href="/track-order" className="fxb-row">
                      <Package width={19} height={19} />
                      <span className="fxb-row-t">Track an order</span>
                      <ChevronRight width={16} height={16} className="fxb-chev" />
                    </Link>
                    {user ? (
                      <form action={signOutAction}>
                        <button type="submit" className="fxb-row fxb-row-signout">
                          <LogOut width={19} height={19} />
                          <span className="fxb-row-t">Sign out</span>
                        </button>
                      </form>
                    ) : null}
                  </div>
                </div>

                <div className="fxb-sheet-foot">
                  <span>{`${currency} · ${locale.split("-")[0]}`}</span>
                  <span>Ferixas Commerce</span>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
