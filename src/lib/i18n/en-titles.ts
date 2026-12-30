/**
 * English titles for pages whose metadata is declared in Arabic.
 *
 * Each English page is a mirror of its Arabic page and inherits that page's metadata, which
 * is declared once, in Arabic. That is why /en/quran served the title "القرآن الكريم | ZIKR"
 * to an English reader. The mirror cannot ask the page for an English title it never
 * declared, so the pages that were reported are listed here until each one declares both.
 *
 * Keyed by the Arabic-tree path. A section page absent from this map keeps its Arabic title,
 * which is honest: it has not been written in English yet. A detail page does not get that
 * exemption - an English address must not answer with an Arabic title tag - so it is named
 * from its slug instead, by englishTitleFor below.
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
  // The Quranic stories section: station-based entries with citations, separate from /stories.
  "/qisas": {
    title: "Quranic Stories",
    description:
      "Quranic stories in ordered stations, each station carried on its tafsir page and cited to Ibn Kathir or al-Tabari.",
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
  "/auth/register": {
    title: "Create an account",
    description: "Create a ZIKR account to keep your bookmarks, reading progress and preferences.",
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
  "/kids/characters": { title: "The drawn cast", description: "The characters of the ZIKR kids series, grouped by the series the scripts give them." },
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

/**
 * Detail routes have no entry in the map above: their title comes from the row, and the row is
 * Arabic. An English address must not answer with an Arabic title tag, so a detail page whose
 * inherited title is Arabic is named from its own slug instead - the last path segment, with
 * the section as the qualifier. Nothing is translated and nothing is invented: the slug is the
 * one identifier the two trees already share.
 */
const SECTION_LABELS: Record<string, string> = {
  stories: "Story",
  qisas: "Quranic story",
  dua: "Dua",
  lessons: "Lesson",
  prophets: "Prophet",
  companions: "Companion",
  scholars: "Scholar",
  battles: "Battle",
  conquests: "Conquest",
  seerah: "Seerah",
  library: "Article",
  videos: "Video",
  reciters: "Reciter",
  kids: "Kids",
  sections: "Sections",
  hadith: "Hadith",
  quran: "Quran",
  tafsir: "Tafsir",
  mushaf: "Mushaf",
};

const SMALL_WORDS = new Set(["al", "el", "of", "the", "and", "wa"]);

/** True when a string carries Arabic script, which must not reach an English title tag. */
export function hasArabic(text: string): boolean {
  return ARABIC.test(text);
}

/** A slug a reader can say: "abu-bakr-siddiq" becomes "Abu Bakr Siddiq". */
export function nameFromSlug(slug: string): string {
  const words = slug.split(/[-_]+/).filter(Boolean);
  return words
    .map((word, index) =>
      index > 0 && SMALL_WORDS.has(word.toLowerCase())
        ? word.toLowerCase()
        : word.charAt(0).toUpperCase() + word.slice(1)
    )
    .join(" ");
}

/**
 * A slug that names nothing: an id such as "zikr-036baaef-960d-4437-8b7d-ef418f4e91cc".
 * Those pages are named by their section alone rather than by a string of hex.
 */
function isOpaqueSlug(slug: string): boolean {
  return slug.split(/[-_]+/).some((part) => /^[0-9a-f]{10,}$/i.test(part));
}

/** The English name for a detail page, from the slug both trees share. */
export function englishNameFromSlug(slug: string, section?: string): string {
  const label = section ? SECTION_LABELS[section] : undefined;
  const clean = (slug ?? "").trim();
  if (!clean) return label ?? "Page";
  if (/^\d+$/.test(clean)) return label ? `${label} ${clean}` : clean;
  if (isOpaqueSlug(clean)) return label ?? "Page";
  const name = nameFromSlug(clean);
  return label ? `${name} — ${label}` : name;
}

const ARABIC = /[\u0600-\u06FF]/;

/**
 * Replace an Arabic title with the English one when the page declares it.
 *
 * A static page declares its English title in the map above. A detail page cannot: its title
 * comes from the row, in Arabic. So when the inherited title carries Arabic and the path names
 * a detail route, the title is derived from the slug rather than left in Arabic on an English
 * page. A title that is already English is never touched.
 */
export function englishTitleFor(path: string, metadata: { title?: unknown; description?: unknown }) {
  const title = typeof metadata.title === "string" ? metadata.title : "";
  const entry = ENGLISH_TITLES[path];
  if (entry) {
    if (title && !ARABIC.test(title)) return metadata;
    return {
      ...metadata,
      title: entry.title,
      description: entry.description ?? metadata.description,
    };
  }
  if (!title || !ARABIC.test(title)) return metadata;
  const segments = path.split("?")[0].split("#")[0].split("/").filter(Boolean);
  if (segments[0] === "en") segments.shift();
  if (segments.length < 2) return metadata; // a section page, not a detail route
  const derived = englishNameFromSlug(segments[segments.length - 1], segments[0]);
  if (!derived || ARABIC.test(derived)) return metadata;
  return { ...metadata, title: derived };
}
