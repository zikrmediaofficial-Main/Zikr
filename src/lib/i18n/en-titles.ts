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
  "/audio": {
    title: "Audio Library",
    description: "One library for the adhan, dhikr, salawat and audio reminders on ZIKR.",
  },
  "/battles": {
    title: "The Prophet's Battles",
    description:
      "An index of the battles and campaigns in the ZIKR library, with their dates, places and the teaching material available.",
  },
  "/companions": {
    title: "The Companions",
    description: "Biographies of the Prophet's companions, published on ZIKR after review.",
  },
  "/competitions": {
    title: "Islamic Competitions",
    description: "Quran and Islamic competitions on ZIKR.",
  },
  "/conquests": {
    title: "Islamic Conquests",
    description:
      "An index of the conquests and historical campaigns in the ZIKR library, with their dates, places, leaders and the teaching content available.",
  },
  "/data-deletion": {
    title: "Data Deletion",
    description: "How to ask ZIKR to delete the data linked to your use of Facebook.",
  },
  "/editorial-policy": {
    title: "Editorial and Sourcing Standards",
    description:
      "How ZIKR chooses Islamic content, shows its sources, corrects mistakes, and keeps general teaching apart from fatwa.",
  },
  "/favorites": {
    title: "Favorites",
    description: "The content you have saved on ZIKR.",
  },
  "/knowledge": {
    title: "Knowledge Centre",
    description: "A practical guide to ZIKR's content, its sources, and how to use and check it.",
  },
  "/lessons": {
    title: "Lessons",
    description:
      "Tajwid and fiqh lessons from the start: a rule, an example from the Quran, and a short exercise after each lesson.",
  },
  "/library": {
    title: "Islamic Library",
    description:
      "ZIKR's library for reading, learning and search, showing content only once it is approved.",
  },
  "/memorization": {
    title: "Quran Memorisation",
    description:
      "Practical plans for memorising and revising the Quran, with progress tracking and recorded recitation.",
  },
  "/mushaf": {
    title: "The Quran",
    description:
      "The complete Quran: 114 surahs and 6,236 verses, with surah browsing, tafsir and recitations.",
  },
  "/plans": {
    title: "Memorisation, Daily Portion and Completion Plans",
    description:
      "One plan sets your goal and your pace, and gives you each day's portion: memorising a juz or a surah, a daily portion, or a full reading.",
  },
  "/privacy": {
    title: "Privacy Policy",
    description:
      "ZIKR's privacy policy: how data, accounts, cookies, advertising and third-party services are handled.",
  },
  "/scholars": {
    title: "Scholars and Preachers",
    description: "Profiles of major Islamic scholars, with references and links you can check.",
  },
  "/sections": {
    title: "ZIKR Sections Guide",
    description: "A structured, searchable map of every section on ZIKR.",
  },
  "/seerah": {
    title: "The Prophet's Biography",
    description:
      "The Prophetic biography in 22 connected stages, from birth to death, covering Mecca and Medina, sourced to Ibn Hisham.",
  },
  "/stories": {
    title: "Islamic Stories",
    description:
      "Stories of the prophets and companions, and documentaries on Islamic history, in a library you can watch and read.",
  },
  "/tafsir": {
    title: "Quran Tafsir",
    description: "The tafsir sources actually available in ZIKR's Quran service.",
  },
  "/wird": {
    title: "Daily Portion and Quran Completion",
    description:
      "Set your daily portion of verses and follow your progress through the Quran, with a consistency counter. Works fully offline.",
  },
  "/zakat": {
    title: "Zakat and the Annual Reminder",
    description:
      "Work out the zakat on your wealth and set a yearly reminder for when it falls due. Works offline.",
  },
  "/kids/achievements": {
    title: "Kids Achievements",
    description: "Stars, badges and a local leaderboard that encourage children to learn and remember.",
  },
  "/kids/audio": {
    title: "Kids Audio",
    description: "Stories, songs and audio dhikr for children, with safe local recording.",
  },
  "/kids/progress": {
    title: "Kids Game Progress",
    description: "Track levels, scores and badges in ZIKR Kids.",
  },
  "/kids/videos": {
    title: "ZIKR Kids Videos",
    description: "Safe, child-focused educational video stories in ZIKR Kids.",
  },
  "/duas": {
    title: "Islamic Duas",
    description: "The collection of narrated Islamic supplications on ZIKR.",
  },
  "/auth/login": {
    title: "Sign in",
    description: "Sign in to or create an account on ZIKR.",
  },
  "/profile": {
    title: "Your Profile",
    description: "Manage your account details and reading preferences on ZIKR.",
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
