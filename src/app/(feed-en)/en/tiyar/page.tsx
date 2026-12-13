// resource-gate: cost requests=13 bytes=274505
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TiyarFeed } from "@/features/tiyar/tiyar-feed";
import feed from "@/features/tiyar/feed.generated.json";
import { isTiyarFeedEnabled } from "@/features/tiyar/flag";
import type { FeedItem } from "@/features/tiyar/types";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "Tiyar al-Dhikr",
  description: "One stream of dhikr: a verse, a story, a recitation, a question.",
  robots: { index: false, follow: false },
};

export default function TiyarEnPage() {
  if (!isTiyarFeedEnabled()) notFound();
  return <TiyarFeed name={feed.name} items={feed.items as FeedItem[]} locale="en" />;
}
