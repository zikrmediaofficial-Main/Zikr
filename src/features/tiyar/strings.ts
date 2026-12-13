export type FeedLocale = "ar" | "en";

export type FeedStrings = {
  families: Record<string, string>;
  kinds: Record<string, string>;
  soundOff: string;
  listen: string;
  playing: string;
  keepOnYoutube: string;
  fullEpisode: string;
  readMore: string;
  chain: string;
  chainHint: string;
  close: string;
  imageFailed: string;
  fullText: string;
  openMushaf: string;
  pickAnswer: string;
  right: string;
  notQuite: string;
};

export const FEED_STRINGS: Record<FeedLocale, FeedStrings> = {
  ar: {
    families: { all: "الكل", word: "كلمة", tale: "حكاية", voice: "صوت وصورة", question: "سؤال" },
    kinds: {
      ayah: "آية",
      hadith: "حديث",
      dua: "دعاء",
      story: "حكاية",
      battle: "غزوة",
      seerah: "سيرة",
      prophet: "نبي",
      recitation: "تلاوة",
      question: "سؤال",
      teaser: "مقطع",
    },
    soundOff: "بدون صوت",
    listen: "تلاوة",
    playing: "شغّالة",
    keepOnYoutube: "كمّل على يوتيوب",
    fullEpisode: "حلقة كاملة",
    readMore: "اقرأ أكثر",
    chain: "السند",
    chainHint: "سلسلة الرواة كما وردت في المصدر",
    close: "إغلاق",
    imageFailed: "تعذّر تحميل الصورة",
    fullText: "النص كامل",
    openMushaf: "افتح المصحف",
    pickAnswer: "اختر إجابة",
    right: "صح",
    notQuite: "مش دقيق",
  },
  en: {
    families: { all: "All", word: "Word", tale: "Story", voice: "Sound", question: "Question" },
    kinds: {
      ayah: "Verse",
      hadith: "Hadith",
      dua: "Dua",
      story: "Story",
      battle: "Battle",
      seerah: "Seerah",
      prophet: "Prophet",
      recitation: "Recitation",
      question: "Question",
      teaser: "Clip",
    },
    soundOff: "Muted",
    listen: "Recitation",
    playing: "Playing",
    keepOnYoutube: "Continue on YouTube",
    fullEpisode: "Full episode",
    readMore: "Read more",
    chain: "Chain",
    chainHint: "The chain of transmission as the source records it",
    close: "Close",
    imageFailed: "Image unavailable",
    fullText: "Full text",
    openMushaf: "Open the mushaf",
    pickAnswer: "Pick an answer",
    right: "Right",
    notQuite: "Not quite",
  },
};
