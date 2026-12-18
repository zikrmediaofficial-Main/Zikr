import type { Metadata } from "next";
import { unstable_noStore as noStore } from "next/cache";
import { kidsDetailMetadata } from "@/features/kids/services/kids-detail-metadata";

/**
 * The English kids detail tree names its own pages.
 *
 * The Arabic tree does this in `(ar)/kids/[slug]/layout.tsx`. Layouts do not cross route trees,
 * so without this file every English kids detail page inherited the root title, and the mirror
 * page below it - which re-exports a client component with no metadata - had nothing to pass on.
 * The canonical comes from the mirror's `englishRouteMetadata`, which now resolves the route
 * pattern against the request's params.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  // The Arabic tree explains this at length: a content slug reads the database during the
  // render, and the build prerenders the registry games in the same route, so without this the
  // read throws "Page changed from static to dynamic at runtime" and the page answers 500.
  noStore();
  return kidsDetailMetadata(slug, "en");
}

export default function EnglishKidsDetailLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
