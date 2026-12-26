import "./globals.css";

export const metadata = { title: "Ferixas Console", robots: { index: false, follow: false } };

/**
 * The old console was deleted and is being rebuilt from docs/ADMIN-REBUILD-SPEC.md.
 * This shell keeps the app building and deployable while the replacement lands.
 */
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
