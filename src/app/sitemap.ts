import type { MetadataRoute } from "next";
import { unstable_cache } from "next/cache";
import { resolveSitemapEntries } from "@/lib/seo/sitemap-entries";
import { getSitemapShard, getSitemapShardCountForEntryCount } from "@/lib/seo/sitemap-shards";

/**
 * The sitemap route: the builder lives in lib/seo/sitemap-entries so that the prebuild bake and this
 * route call the same code. Everything about how the entries are built - and why the baked artefact
 * exists as a floor - is documented there, not here.
 */
export const dynamic = "force-dynamic";

export async function getSitemapShardCount(): Promise<number> {
  const entries = await getSitemapEntries();
  return getSitemapShardCountForEntryCount(entries.length);
}

/**
 * The tag is what makes the cache follow a publish; the six hours are a bound on top of it, not
 * instead of it. The earlier note rejected a TIME-based revalidate because a fetch-level revalidate
 * turns the route into ISR - that reasoning is about the route, and it still holds. This option is the
 * cache's own expiry: if a publish path ever fails to revalidate the tag, or an isolate holds entries
 * that no publish has touched, the entries still rebuild on a clock rather than living as long as the
 * isolate does.
 *
 * The cache key moved to v2 with the bake: an isolate holding v1 entries would otherwise keep serving
 * them across the deploy that introduced the floor.
 */
export const getSitemapEntries = unstable_cache(resolveSitemapEntries, ["sitemap-entries-v2"], {
  tags: ["sitemap"],
  revalidate: 60 * 60 * 6,
});

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return getSitemapShard(await getSitemapEntries(), 0);
}
