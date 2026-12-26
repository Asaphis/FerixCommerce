import "./globals.css";

export const metadata = {
  title: "Ferixas Console",
  robots: { index: false, follow: false },
  icons: { icon: "/favicon.svg" },
};

/**
 * The console the owner approved, wired to the live API: pages, sections,
 * pictures, departments, brands, products, orders and switches.
 */
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
