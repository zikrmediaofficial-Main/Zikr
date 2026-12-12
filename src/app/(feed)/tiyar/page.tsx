import { TiyarFeed } from "@/features/tiyar/tiyar-feed";
import feed from "@/features/tiyar/feed.generated.json";
import type { FeedItem } from "@/features/tiyar/types";

/**
 * The feed is built from a JSON file at build time and reads nothing per request, so it is
 * prerendered and served from the asset cache: a view costs a cache hit, not an invocation.
 */
export const dynamic = "force-static";

export default function TiyarPage() {
  return <TiyarFeed name={feed.name} items={feed.items as FeedItem[]} />;
}
