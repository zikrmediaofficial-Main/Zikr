import type { Metadata } from "next";

import { kidsDetailMetadata } from "@/features/kids/services/kids-detail-metadata";

/**
 * A title for every kids detail page.
 *
 * The page itself is a client component and cannot export generateMetadata, so before this every
 * game and every story under /kids inherited the root title and search engines saw one tag for all
 * of them. A layout may export metadata and is a server component, which is the smallest place to
 * put it without turning a 540-line client page into two files.
 */
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  return kidsDetailMetadata(slug, "ar");
}

export default function KidsDetailLayout({ children }: { children: React.ReactNode }) {
  return children;
}
