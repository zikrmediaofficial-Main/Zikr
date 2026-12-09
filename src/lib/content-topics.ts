/**
 * Content topics.
 *
 * One small, fixed vocabulary that every content kind can be mapped into, so items from
 * different sections can be linked to each other. Article tags, dua occasions and video
 * categories all describe the same handful of subjects in their own words; this module is
 * the only place that translation lives.
 *
 * Matching is keyword based on purpose: titles and tags on the platform are written by
 * humans in Arabic and English, and a curated keyword list is auditable in a way that an
 * opaque similarity score is not. Anything that matches no topic stays unlinked rather
 * than being forced into the nearest one.
 */

export type ContentTopicSlug =
  | "quran"
  | "tafsir"
  | "hadith"
  | "seerah"
  | "aqeedah"
  | "fiqh"
  | "dua"
  | "tazkiyah"
  | "family"
  | "knowledge"
  | "hardship"
  | "history"
  | "kids";

export type ContentTopic = {
  slug: ContentTopicSlug;
  labelAr: string;
  labelEn: string;
  /** Substrings matched against normalized Arabic and lower-cased English text. */
  keywords: string[];
};

export const CONTENT_TOPICS: ContentTopic[] = [
  {
    slug: "quran",
    labelAr: "القرآن وعلومه",
    labelEn: "Quran",
    keywords: [
      "قرآن",
      "القران",
      "سورة",
      "سوره",
      "آية",
      "ايه",
      "تلاوة",
      "مصحف",
      "تجويد",
      "quran",
      "surah",
      "recit",
      "mushaf",
      "tajweed",
    ],
  },
  {
    slug: "tafsir",
    labelAr: "التفسير",
    labelEn: "Tafsir",
    keywords: ["تفسير", "tafsir", "exegesis"],
  },
  {
    slug: "hadith",
    labelAr: "الحديث والسنة",
    labelEn: "Hadith",
    keywords: ["حديث", "السنة", "سند", "تخريج", "hadith", "sunnah", "isnad"],
  },
  {
    slug: "seerah",
    labelAr: "السيرة وقصص الأنبياء",
    labelEn: "Seerah and prophets",
    keywords: [
      "سيرة",
      "النبي",
      "الأنبياء",
      "الانبياء",
      "الصحابة",
      "companions",
      "prophets",
      "seerah",
      "story of",
    ],
  },
  {
    slug: "aqeedah",
    labelAr: "العقيدة",
    labelEn: "Creed",
    keywords: ["عقيدة", "توحيد", "أسماء الله", "اسماء الله", "aqeedah", "creed", "tawheed"],
  },
  {
    slug: "fiqh",
    labelAr: "الفقه والعبادات",
    labelEn: "Fiqh and worship",
    keywords: [
      "فقه",
      "العبادة",
      "العبادات",
      "الصلاة",
      "الزكاة",
      "الصيام",
      "الحج",
      "الوضوء",
      "القبلة",
      "fiqh",
      "prayer",
      "zakat",
      "fasting",
      "wudu",
      "qibla",
    ],
  },
  {
    slug: "dua",
    labelAr: "الدعاء والأذكار",
    labelEn: "Dua and adhkar",
    keywords: [
      "دعاء",
      "أذكار",
      "اذكار",
      "ذكر",
      "تسبيح",
      "استغفار",
      "dua",
      "adhkar",
      "dhikr",
      "tasbeeh",
    ],
  },
  {
    slug: "tazkiyah",
    labelAr: "التزكية",
    labelEn: "Self-purification",
    keywords: [
      "تزكية",
      "القلب",
      "التوبة",
      "التقوى",
      "الصبر",
      "الإخلاص",
      "الاخلاص",
      "tazkiyah",
      "repentance",
      "sincerity",
      "patience",
    ],
  },
  {
    slug: "family",
    labelAr: "الأسرة والتربية",
    labelEn: "Family",
    keywords: [
      "الأسرة",
      "الاسرة",
      "الوالدين",
      "الذرية",
      "الأطفال",
      "الاطفال",
      "التربية",
      "الزواج",
      "family",
      "parents",
      "children",
      "marriage",
    ],
  },
  {
    slug: "knowledge",
    labelAr: "العلم والتعلم",
    labelEn: "Knowledge",
    keywords: ["العلم", "تعليم", "تعلم", "الدراسة", "الحفظ", "المعلم", "knowledge", "study", "learn"],
  },
  {
    slug: "hardship",
    labelAr: "الكرب والفرج",
    labelEn: "Hardship and relief",
    keywords: ["الكرب", "الشدة", "الشدائد", "الضيق", "الهم", "الحزن", "الفرج", "hardship", "distress", "grief"],
  },
  {
    slug: "history",
    labelAr: "التاريخ والسيرة العامة",
    labelEn: "History",
    keywords: ["التاريخ", "الحضارة", "مصر", "history", "civilization", "egypt"],
  },
  {
    slug: "kids",
    labelAr: "محتوى الأطفال",
    labelEn: "Kids",
    keywords: ["الأطفال", "الاطفال", "kids", "children stories"],
  },
];

const TOPIC_BY_SLUG = new Map(CONTENT_TOPICS.map(topic => [topic.slug, topic]));

/** Article and video category slugs already carry a subject; map them straight across. */
const CATEGORY_TOPICS: Record<string, ContentTopicSlug[]> = {
  history: ["history", "seerah"],
  tazkiyah: ["tazkiyah"],
  aqeedah: ["aqeedah"],
  fiqh: ["fiqh"],
  quran: ["quran"],
  "duas-adhkar": ["dua"],
  "adhkar-verified": ["dua"],
  "sunnah-verified": ["hadith"],
  "quran-verified": ["quran"],
  "quran-tafsir": ["tafsir", "quran"],
  "general-reminders": ["tazkiyah"],
  "kids-stories": ["kids"],
  "prophets-stories": ["seerah", "kids"],
};

const ARABIC_DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;

/**
 * Fold Arabic orthography so "القرآن" and "القران" match, and lower-case Latin text.
 * Deliberately conservative: it never strips a letter that changes the word.
 */
export function normalizeTopicText(value: string): string {
  return value
    .normalize("NFKC")
    .replace(ARABIC_DIACRITICS, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[ؤئ]/g, "ء")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function topicsFromText(text: string): ContentTopicSlug[] {
  const normalized = normalizeTopicText(text);
  if (!normalized) return [];
  return CONTENT_TOPICS.filter(topic =>
    topic.keywords.some(keyword => normalized.includes(normalizeTopicText(keyword))),
  ).map(topic => topic.slug);
}

function topicsFromCategory(categorySlug: string | null | undefined): ContentTopicSlug[] {
  if (!categorySlug) return [];
  return CATEGORY_TOPICS[categorySlug.trim().toLowerCase()] ?? [];
}

function unique(values: ContentTopicSlug[]): ContentTopicSlug[] {
  return [...new Set(values)];
}

export type ArticleTopicInput = {
  categorySlug?: string | null;
  tags?: string[] | null;
  titleAr?: string | null;
};

export function topicsForArticle(input: ArticleTopicInput): ContentTopicSlug[] {
  const fromTags = (input.tags ?? []).flatMap(tag => topicsFromText(tag));
  const fromTitle = topicsFromText(input.titleAr ?? "");
  return unique([...topicsFromCategory(input.categorySlug), ...fromTags, ...fromTitle]);
}

export type DuaTopicInput = {
  categorySlug?: string | null;
  occasionAr?: string | null;
  titleAr?: string | null;
};

export function topicsForDua(input: DuaTopicInput): ContentTopicSlug[] {
  const fromOccasion = topicsFromText(input.occasionAr ?? "");
  const fromTitle = topicsFromText(input.titleAr ?? "");
  const fromCategory = topicsFromCategory(input.categorySlug);
  // A dua is always a dua, even when its occasion sentence names no other subject.
  return unique([...fromCategory, ...fromOccasion, ...fromTitle, "dua"]);
}

export type VideoTopicInput = {
  categorySlug?: string | null;
  title?: string | null;
  description?: string | null;
};

export function topicsForVideo(input: VideoTopicInput): ContentTopicSlug[] {
  const fromText = topicsFromText(`${input.title ?? ""} ${input.description ?? ""}`);
  return unique([...topicsFromCategory(input.categorySlug), ...fromText]);
}

export function contentTopic(slug: string): ContentTopic | undefined {
  return TOPIC_BY_SLUG.get(slug as ContentTopicSlug);
}

/**
 * Occasions each topic makes relevant. Used to hang content off the calendar without a
 * hand-written edge per item, and kept short so the calendar stays a real signal.
 */
export const TOPIC_OCCASIONS: Partial<Record<ContentTopicSlug, string[]>> = {
  quran: ["ramadan", "laylat-al-qadr"],
  tafsir: ["ramadan"],
  hadith: ["mawlid"],
  seerah: ["mawlid", "isra-miraj"],
  fiqh: ["eid-al-fitr", "eid-al-adha", "arafah"],
  dua: ["yawm-al-jumua", "arafah"],
  tazkiyah: ["al-ayyam-al-bid", "yawm-al-jumua"],
  family: ["mothers-day"],
  hardship: ["yawm-al-jumua"],
};
