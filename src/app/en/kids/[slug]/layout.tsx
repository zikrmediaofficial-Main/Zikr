import type { Metadata } from "next";

import { kidsDetailMetadata } from "@/features/kids/services/kids-detail-metadata";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  return kidsDetailMetadata(slug, "en");
}

export default function EnglishKidsDetailLayout({ children }: { children: React.ReactNode }) {
  return children;
}
