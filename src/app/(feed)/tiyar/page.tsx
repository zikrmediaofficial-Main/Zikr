// resource-gate: cost requests=13 bytes=275185
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TiyarFeed } from "@/features/tiyar/tiyar-feed";
import feed from "@/features/tiyar/feed.generated.json";
import { isTiyarFeedEnabled } from "@/features/tiyar/flag";
import type { FeedItem } from "@/features/tiyar/types";

// resource-gate: cost requests=13 bytes=275163
// Measured by the feed lane on a production build with an empty cache on 2026-12-13. The route is
// flagged off in production, so the daily measurement cannot see it and this is the only number
// that will exist for it. The scene backdrop is a CSS image-set and the two figures are
// next/image with unoptimized, so no /_next/image request appears in the count.

/**
 * The feed is built from a JSON file at build time and reads nothing per request, so it is
 * prerendered and served from the asset cache: a view costs a cache hit, not an invocation.
 */
export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "تيار الذكر",
  description: "تيار واحد للذكر: كلمة، وحكاية، وصوت، وسؤال.",
  robots: { index: false, follow: false },
};

export default function TiyarPage() {
  if (!isTiyarFeedEnabled()) notFound();
  return <TiyarFeed name={feed.name} items={feed.items as FeedItem[]} locale="ar" />;
}
