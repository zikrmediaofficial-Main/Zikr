// resource-gate: cost requests=13 bytes=275540
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TiyarFeed } from "@/features/tiyar/tiyar-feed";
import feed from "@/features/tiyar/feed.generated.json";
import { isTiyarFeedEnabled } from "@/features/tiyar/flag";
import type { FeedItem } from "@/features/tiyar/types";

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
