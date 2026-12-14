import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site";
import { reciters } from "@/features/quran/data/fallback";

/**
 * The English reciter pages name themselves.
 *
 * Same shape as kids: the Arabic tree has `(ar)/reciters/[slug]/layout.tsx`, layouts do not
 * cross route trees, and the English mirror page re-exports a client component, so all 172
 * English reciter pages served the site default title and a canonical containing the literal
 * "[slug]".
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const reciter = reciters.find((entry) => entry.id === slug || entry.code === slug);
  return pageMetadata({
    title: reciter ? reciter.nameEn : "Quran Reciters",
    description: reciter
      ? "Listen to full surahs recited by " + reciter.nameEn + " in high quality audio."
      : "Reciter profile and full-surah audio for the Quran.",
    path: "/en/reciters/" + slug,
  });
}

export default function EnglishReciterSlugLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
