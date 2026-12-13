import type { Metadata, Viewport } from "next";
import "@/features/tiyar/tiyar.css";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0E4B45",
};

/**
 * The English mirror of the تيار surface: same component, same stylesheet, its own
 * chromeless document root so it does not pick up the site shell either.
 */
export default function FeedEnRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" dir="ltr">
      <body>{children}</body>
    </html>
  );
}
