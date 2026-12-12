/**
 * English titles for pages whose metadata is declared in Arabic.
 *
 * Each English page is a mirror of its Arabic page and inherits that page's metadata, which
 * is declared once, in Arabic. That is why /en/quran served the title "القرآن الكريم | ZIKR"
 * to an English reader. The mirror cannot ask the page for an English title it never
 * declared, so the pages that were reported are listed here until each one declares both.
 *
 * Keyed by the Arabic-tree path. A page absent from this map keeps its Arabic title, which
 * is honest: it has not been written in English yet.
 */
export type EnglishTitle = { title: string; description?: string };

export const ENGLISH_TITLES: Record<string, EnglishTitle> = {
  "/quran": {
    title: "The Holy Quran",
    description:
      "Read and listen to the complete Quran: 114 surahs with tafsir and recitations by leading reciters.",
  },
  "/kids/games": {
    title: "ZIKR Kids | Games",
    description: "Short, calm games that build memory, focus and sequencing for children.",
  },
  "/offline-library": {
    title: "Offline Library",
    description: "Download the Quran, tafsir, hadith and adhkar so ZIKR works without a connection.",
  },
  "/about": {
    title: "About ZIKR",
    description: "What ZIKR is, where its content comes from, and how it is kept accurate.",
  },
  "/about/founder": {
    title: "About the founder",
    description: "Mohamed Alaa, founder and developer of ZIKR: a short biography and his work, with links.",
  },
  "/platform": {
    title: "How to use ZIKR",
    description: "A short guide to reading, listening, saving and searching across ZIKR.",
  },
  "/spiritual-ai": {
    title: "Spiritual Companion",
    description:
      "An assistant that answers your questions of faith from the ZIKR library, shows the sources it used, and never issues a binding ruling.",
  },
  "/terms": {
    title: "Terms of use",
    description: "The terms that govern the use of the ZIKR app and website.",
  },
};

const ARABIC = /[\u0600-\u06FF]/;

/** Replace an Arabic title with the English one when the page declares it. */
export function englishTitleFor(path: string, metadata: { title?: unknown; description?: unknown }) {
  const entry = ENGLISH_TITLES[path];
  if (!entry) return metadata;
  const title = typeof metadata.title === "string" ? metadata.title : "";
  if (title && !ARABIC.test(title)) return metadata;
  return {
    ...metadata,
    title: entry.title,
    description: entry.description ?? metadata.description,
  };
}
