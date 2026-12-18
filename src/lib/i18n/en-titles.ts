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
  // The licences page declares its metadata in Arabic, so its English mirror inherits the
  // Arabic title unless it is named here. The test caught this before the page shipped.
  "/licences": {
    title: "Sources and licences",
    description: "Every source the site uses: what it is, where it came from, the rights position on record, and what its licence covers.",
  },
  "/onboarding": {
    title: "Getting started",
    description: "Four short steps after sign-up: prayer times, reminders, and the sections you want to see.",
  },
  // The home route names itself in Arabic and the mirror inherits it. Its English title is a
  // phrase rather than the brand, because the root template already appends the site name.
  "/": {
    title: "The Quran, remembrance and learning",
    description: "An organised Islamic platform for the Quran, dhikr, hadith and daily worship, with sources shown.",
  },
  "/quran": {
    title: "The Holy Quran",
    description:
      "Read and listen to the complete Quran: 114 surahs with tafsir and recitations by leading reciters.",
  },
  "/kids/games": {
    title: "Kids Games",
    description: "Short, calm games that build memory, focus and sequencing for children.",
  },
  "/offline-library": {
    title: "Offline Library",
    description: "Download the Quran, tafsir, hadith and adhkar so ZIKR works without a connection.",
  },
  "/about": {
    title: "About",
    description: "What ZIKR is, where its content comes from, and how it is kept accurate.",
  },
  "/about/founder": {
    title: "About the founder",
    description: "Mohamed Alaa, founder and developer of ZIKR: a short biography and his work, with links.",
  },
  "/platform": {
    title: "How to use the platform",
    description: "A short guide to reading, listening, saving and searching across ZIKR.",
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
  "/battles/conquests": {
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
  "/layl": {
    title: "Two minutes with Layl",
    description: "A short programme on the Quran, remembrance, prayer and character: two minutes, one idea, a written reference with every episode.",
  },
  "/lessons": {
    title: "Lessons",
    description:
      "Tajwid and fiqh lessons from the start: a rule, an example from the Quran, and a short exercise after each lesson.",
  },
  "/library/knowledge": {
    title: "Islamic Library",
    description:
      "ZIKR's library for reading, learning and search, showing content only once it is approved.",
  },
  "/wird/memorization": {
    title: "Quran Memorisation",
    description:
      "Practical plans for memorising and revising the Quran, with progress tracking and recorded recitation.",
  },
  "/mushaf": {
    title: "The Quran",
    description:
      "The complete Quran: 114 surahs and 6,236 verses, with surah browsing, tafsir and recitations.",
  },
  "/wird/plan": {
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
    // The title template appends "| ZIKR", so naming the brand here too shows it twice.
    title: "Sections Guide",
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
    title: "Kids Videos",
    description: "Safe, child-focused educational video stories in ZIKR Kids.",
  },
  "/duas": {
    title: "Islamic Duas",
    description: "The collection of narrated Islamic supplications on ZIKR.",
  },
  "/auth/forgot": {
    title: "Reset your password",
    description: "Ask for a recovery link and set a new password for your ZIKR account.",
  },
  "/auth/reset": {
    title: "Choose a new password",
    description: "Set a new password for your ZIKR account.",
  },
  "/auth/login": {
    title: "Sign in",
    description: "Sign in to or create an account on ZIKR.",
  },
  "/profile": {
    title: "Your Profile",
    description: "Manage your account details and reading preferences on ZIKR.",
  },
  "/access-unavailable": {
    title: "Could not verify your permissions",
    description: "The admin panel could not read your role just now. Nothing changed in your account and no permission was withdrawn.",
  },
  "/adhkar": { title: "Adhkar Guide", description: "The adhkar on ZIKR, arranged by occasion, with the sources behind them." },
  "/library": { title: "Islamic Articles", description: "Editorial articles on Islamic topics, shown with their sources." },
  "/contact": { title: "Contact us", description: "How to reach ZIKR, and how to send a correction or a question." },
  "/dua": { title: "Islamic Duas", description: "Supplications from the Quran and the Sunnah, with their sources." },
  "/faq": { title: "Frequently asked questions", description: "Answers to the questions ZIKR is asked most." },
  "/kids": { title: "Kids", description: "Stories, games and learning content for children, without comparison or pressure." },
  "/kids/adventures": { title: "Kids Adventures", description: "Short adventures that teach a child one value at a time." },
  "/kids/parent-dashboard": { title: "Parent Dashboard", description: "Follow a child's progress in ZIKR Kids without comparison or punishment." },
  "/kids/puzzle": { title: "Kids Puzzles", description: "Ordering puzzles for children: the pillars of Islam, wudu, the caliphs and more." },
  "/occasions": { title: "Islamic Occasions", description: "Islamic dates and occasions through the year, with their sources." },
  "/tawasheeh/poetry": { title: "Poetry", description: "Arabic poetry selected and shown with its attribution." },
  "/prayer-times": { title: "Prayer Times", description: "Prayer times calculated for your city, with the calculation method you choose." },
  "/qibla": { title: "Qibla Direction", description: "The qibla direction from where you are, with the method explained." },
  "/radio": { title: "Radio", description: "Quran recitation streams you can listen to without downloading anything." },
  "/ramadan": { title: "Ramadan", description: "Ramadan tools and content: the khatmah plan, reminders and supplications." },
  "/reciters": { title: "Reciters", description: "The reciters whose recitations ZIKR streams, and what is available for each." },
  "/search": { title: "Search", description: "Search the Quran, hadith, supplications and articles in one place." },
  "/settings": { title: "Settings", description: "Your reading, language, prayer and notification settings on ZIKR." },
  "/spiritual-ai": { title: "Spiritual Companion", description: "A companion for questions and reflection that shows its sources and never issues a fatwa." },
  "/tasbeeh": { title: "Tasbih Counter", description: "A dhikr counter that keeps your count on your device." },
  "/tawasheeh": { title: "Tawasheeh", description: "Anasheed and spoken pieces, shown with their attribution." },
  "/topics": { title: "Topics", description: "Browse ZIKR by topic across the Quran, hadith, articles and stories." },
  "/youtube": { title: "Videos and social channels", description: "ZIKR's official video channels and the latest published videos." },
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
