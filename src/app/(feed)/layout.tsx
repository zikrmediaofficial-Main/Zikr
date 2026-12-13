import type { Metadata, Viewport } from "next";
import "@/features/tiyar/tiyar.css";
import { scheherazade } from "@/features/tiyar/font";

export const metadata: Metadata = {
  title: "تيار الذكر",
  description: "تيار واحد للذكر: كلمة، وحكاية، وصوت، وسؤال.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0E4B45",
};

/**
 * تيار is a full-screen surface, so it does not render inside the site shell: no navbar,
 * no footer, no sidebar. It is its own document root, which also keeps it free of the
 * shell's server-side settings reads.
 */
export default function FeedRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" className={scheherazade.variable}>
      <body>{children}</body>
    </html>
  );
}
