import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Toaster } from "sonner";
import "./globals.css";
import { FerixFooter, FerixHeader } from "@/components/ferix/chrome";
import { FerixMobileNav } from "@/components/ferix/mobile-nav";
import { headerState } from "@/lib/data";
import { getCategories, getMenuCounts, getShipping } from "@/lib/api";

const display = localFont({
  src: [{ path: "./fonts/bricolage-grotesque.woff2", weight: "200 800", style: "normal" }],
  variable: "--font-bricolage",
  display: "swap",
  fallback: ["Georgia", "serif"],
});

const body = localFont({
  src: [{ path: "./fonts/archivo.woff2", weight: "100 900", style: "normal" }],
  variable: "--font-archivo",
  display: "swap",
  fallback: ["Helvetica", "Arial", "sans-serif"],
});

const mono = localFont({
  src: [
    { path: "./fonts/ibm-plex-mono-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/ibm-plex-mono-500.woff2", weight: "500", style: "normal" },
    { path: "./fonts/ibm-plex-mono-600.woff2", weight: "600", style: "normal" },
  ],
  variable: "--font-plex",
  display: "swap",
  fallback: ["ui-monospace", "monospace"],
});

export const metadata: Metadata = {
  title: "Ferixas Marketplace",
  description: "Approved products from independent sellers.",
  icons: { icon: "/favicon.svg" },
};

/** `viewportFit: cover` is what makes the bottom tab bar respect the iPhone home indicator. */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#14100d",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [{ user, cartCount }, categoryFeed, shipping, menuCounts] = await Promise.all([
    headerState().catch(() => ({ user: null, cartCount: 0 })),
    getCategories().catch(() => ({ categories: [] })),
    getShipping().catch(() => ({ freeShippingOver: 0 })),
    getMenuCounts().catch(() => ({ departments: 0, stores: 0, brands: 0, collections: 0 })),
  ]);

  return (
    <html lang="en">
      <body className={`fxb-root ${display.variable} ${body.variable} ${mono.variable} antialiased`}>
        <div className="flex min-h-screen flex-col">
          <FerixHeader
            user={user}
            cartCount={cartCount}
            categories={categoryFeed.categories}
            freeShippingOver={shipping.freeShippingOver}
            menuCounts={menuCounts}
          />
          <main className="flex-1">{children}</main>
          <FerixFooter freeShippingOver={shipping.freeShippingOver} signedIn={Boolean(user)} />
          <FerixMobileNav cartCount={cartCount} />
        </div>
        <Toaster position="top-center" />
      </body>
    </html>
  );
}
