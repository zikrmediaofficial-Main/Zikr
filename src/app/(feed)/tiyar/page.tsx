import { TiyarFeed } from "@/features/tiyar/tiyar-feed";
import feed from "@/features/tiyar/feed.generated.json";
import type { FeedItem } from "@/features/tiyar/types";

export default function TiyarPage() {
  return <TiyarFeed name={feed.name} items={feed.items as FeedItem[]} />;
}
