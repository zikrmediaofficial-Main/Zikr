import type { Metadata } from "next";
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
  return kidsDetailMetadata(slug, "en");
}

export default function EnglishKidsDetailLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
