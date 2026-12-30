/**
 * A verse reference, checked against the Quran the site actually serves - both halves of it.
 *
 * WHY THIS FILE EXISTS
 *
 * The hadith references had a gate and the verse references had none. On 30 December 2026 episode 3 of
 * «مع ليل» told the story of Ka'b ibn Malik and named «آل عمران ١٣٥–١٣٦»; the verse it quotes is
 * at-Tawbah 117-118. Nobody caught it but a person reading, because nothing in the repository could
 * answer the question "does this number name this verse". The repository does ship the whole Quran
 * (public/offline-content/v1/ayahs.json, 6,236 ayahs), so the question was answerable all along.
 *
 * Resolving the number is only half of it. A right number with the wrong words passes a number check
 * and still misquotes the Quran in a film, so the check also matches the words the episode quotes
 * against the words of the ayah it names. That is the half that catches a citation copied from a
 * remembered edition or a paraphrase passed off as a quotation.
 *
 * Arabic here arrives in two orthographies: the snapshot writes rasm (ٱلنبى, ٱلمهجرين) and the
 * episodes write imlaa'i with diacritics (النَّبِيِّ, الْمُهَاجِرِينَ). Comparison is therefore done on a
 * skeleton - diacritics, hamza forms and weak letters removed - and a quotation counts as found when
 * its words are present in the ayah, not when the strings are equal.
 */

export type QuranReference = { surah: number; from: number; to: number };

export type AyahRow = { surah_id: number; ayah_number: number; text_ar: string };

const ARABIC_INDIC = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];

export function arabicIndic(value: number | string): string {
  return String(value).replace(/[0-9]/g, (digit) => ARABIC_INDIC[Number(digit)] ?? digit);
}

/**
 * The verse a URL names, or null.
 *
 * Two shapes appear in the repository: `https://quran.com/39/53` and a range written
 * `https://quran.com/3/135-136`. A single surah URL (`https://quran.com/103`) names no ayah and is
 * not a verse reference, so it parses to null rather than to verse 1.
 */
export function parseQuranReference(url: string | null | undefined): QuranReference | null {
  const value = String(url ?? "").trim();
  if (!value) return null;
  const match = value.match(/quran\.com\/(\d{1,3})\/(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?/i);
  if (!match) return null;
  const surah = Number(match[1]);
  const from = Number(match[2]);
  const to = Number(match[3] ?? match[2]);
  if (!surah || !from || !to) return null;
  return { surah, from: Math.min(from, to), to: Math.max(from, to) };
}

/** «الزمر ٥٣» or «التوبة ١١٧–١١٨», built from the reference and the surah table. */
export function quranReferenceLabel(reference: QuranReference, surahName: string): string {
  const name = surahName.trim() || `سورة ${reference.surah}`;
  return reference.from === reference.to
    ? `${name} ${arabicIndic(reference.from)}`
    : `${name} ${arabicIndic(reference.from)}–${arabicIndic(reference.to)}`;
}

/** The site's own page for the verse. */
export function quranReferenceUrl(reference: QuranReference): string {
  return reference.from === reference.to
    ? `https://quran.com/${reference.surah}/${reference.from}`
    : `https://quran.com/${reference.surah}/${reference.from}-${reference.to}`;
}

/** Diacritics stripped, hamza forms folded, tatweel removed: the form two orthographies share. */
export function normalizeArabic(text: string): string {
  return String(text ?? "")
    .replace(/[\u0640]/g, "")
    .replace(/[\u064B-\u0652\u0670\u06D6-\u06ED\u08F0-\u08F2]/g, "")
    .replace(/[\u0623\u0625\u0622\u0671\u0672\u0673]/g, "\u0627")
    .replace(/[\u0649]/g, "\u064A")
    .replace(/[\u0629]/g, "\u0647")
    .replace(/[\u0624]/g, "\u0648")
    .replace(/[\u0626]/g, "\u064A")
    .replace(/\u0621/g, "")
    .replace(/[^\u0621-\u064A\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The comparison form: no definite article, no weak letters, so ٱلمهجرين and المهاجرين agree. */
export function arabicSkeleton(text: string): string[] {
  return normalizeArabic(text)
    .split(" ")
    .filter(Boolean)
    .map((word) => word.replace(/^ال/, "").replace(/[\u0627\u0648\u064A\u0649]/g, ""))
    .filter((word) => word.length > 1);
}

export type VerseFinding = {
  episode: number;
  reference: QuranReference | null;
  quote: string | null;
  status: "resolved" | "missing-ayah" | "found-elsewhere" | "unmatched" | "no-quotation";
  /** Where the quoted words actually are, when they are anywhere. */
  foundAt: { surah: number; ayah: number } | null;
  /** The words of the quotation the named verse does not contain. */
  unmatchedWords: string[];
  note: string;
};

export type VerseCheck = {
  /** Ayahs the programme names, and that the snapshot contains. */
  resolved: number;
  /** Quotations that were found inside the verse their episode names. */
  quotations: number;
  failures: VerseFinding[];
  /** One line per episode, so a passing run still says what it read. */
  notes: string[];
};

const QUOTE = /«([^»]{4,})»/g;

function coverage(quoteTokens: string[], ayahTokens: Set<string>): number {
  if (quoteTokens.length === 0) return 0;
  let hit = 0;
  for (const token of quoteTokens) if (ayahTokens.has(token)) hit += 1;
  return hit / quoteTokens.length;
}

/**
 * Check every verse the programme names, and every quotation it makes.
 *
 * A quotation is checked against the verse its episode names. When its words are somewhere else, the
 * finding says where: that is the difference between "verse mismatch" and the sentence a person can
 * act on. When its words are nowhere, the finding lists the words that did not match, so the next
 * person does not have to re-derive them.
 */
export function checkVerseQuotations(
  episodes: ReadonlyArray<{ number: number; script: string; referenceUrl?: string; references?: ReadonlyArray<{ bookSlug: string; number: number }> }>,
  ayahs: readonly AyahRow[],
  options: {
    threshold?: number;
    /** The text of a hadith the episode names, when the caller can supply it. */
    hadithText?: (episode: { references?: ReadonlyArray<{ bookSlug: string; number: number }> }) => string;
  } = {},
): VerseCheck {
  const threshold = options.threshold ?? 0.7;
  const skeletons = new Map<string, Set<string>>();
  for (const ayah of ayahs) skeletons.set(`${ayah.surah_id}:${ayah.ayah_number}`, new Set(arabicSkeleton(ayah.text_ar)));

  let resolved = 0;
  let quotations = 0;
  const failures: VerseFinding[] = [];
  const notes: string[] = [];

  for (const episode of episodes) {
    const reference = parseQuranReference(episode.referenceUrl);
    if (!reference) continue;

    const named: string[] = [];
    for (let ayah = reference.from; ayah <= reference.to; ayah += 1) {
      const key = `${reference.surah}:${ayah}`;
      if (skeletons.has(key)) {
        resolved += 1;
        named.push(key);
      } else {
        failures.push({
          episode: episode.number,
          reference,
          quote: null,
          status: "missing-ayah",
          foundAt: null,
          unmatchedWords: [],
          note: `الحلقة ${episode.number} تنسب إلى ${reference.surah}:${ayah} وهو غير موجود في المصحف المخزَّن.`,
        });
      }
    }

    const namedTokens = new Set<string>();
    for (const key of named) for (const token of skeletons.get(key) ?? []) namedTokens.add(token);
    const hadithTokens = new Set<string>(options.hadithText ? arabicSkeleton(options.hadithText(episode)) : []);

    let foundHere = 0;
    for (const match of episode.script.matchAll(QUOTE)) {
      const quote = match[1].trim();
      const tokens = arabicSkeleton(quote);
      if (tokens.length < 2) continue;

      const inRange = coverage(tokens, namedTokens);
      if (inRange >= threshold) {
        foundHere += 1;
        quotations += 1;
        continue;
      }
      // The words of a hadith the episode names are the hadith's words, even when the hadith itself
      // quotes the Quran. They are not a mis-cited verse.
      if (hadithTokens.size > 0 && coverage(tokens, hadithTokens) >= 0.8) continue;

      let best = { key: "", score: 0 };
      for (const [key, set] of skeletons) {
        const score = coverage(tokens, set);
        if (score > best.score) best = { key, score };
      }
      const unmatchedWords = tokens.filter((token) => !namedTokens.has(token));
      if (best.score >= 0.85 && tokens.length >= 4) {
        const [surah, ayah] = best.key.split(":").map(Number);
        failures.push({
          episode: episode.number,
          reference,
          quote,
          status: "found-elsewhere",
          foundAt: { surah, ayah },
          unmatchedWords,
          note: `الحلقة ${episode.number}: الاقتباس موجود في ${surah}:${ayah} لا في ${reference.surah}:${reference.from}${reference.to === reference.from ? "" : `–${reference.to}`}.`,
        });
      } else if (inRange >= 0.4) {
        failures.push({
          episode: episode.number,
          reference,
          quote,
          status: "unmatched",
          foundAt: best.key ? { surah: Number(best.key.split(":")[0]), ayah: Number(best.key.split(":")[1]) } : null,
          unmatchedWords,
          note: `الحلقة ${episode.number}: ${unmatchedWords.length} كلمة من الاقتباس غير موجودة في ${reference.surah}:${reference.from}${reference.to === reference.from ? "" : `–${reference.to}`} ولا في أي آية أخرى.`,
        });
      }
    }
    const alreadyReported = failures.some((failure) => failure.episode === episode.number);
    if (foundHere === 0 && named.length > 0 && !alreadyReported) {
      failures.push({
        episode: episode.number,
        reference,
        quote: null,
        status: "no-quotation",
        foundAt: null,
        unmatchedWords: [],
        note: `الحلقة ${episode.number} تنسب إلى ${reference.surah}:${reference.from}${reference.to === reference.from ? "" : `–${reference.to}`} ولا تقتبس منه أي كلمة.`,
      });
    }
    notes.push(`الحلقة ${episode.number}: ${named.join(", ")} — ${named.length} آية موجودة، ${foundHere} اقتباس مطابق.`);
  }

  return { resolved, quotations, failures, notes };
}

/**
 * The surah names the channel prints, so a verse label can be built from the reference it names.
 *
 * The names live here rather than being read from surahs.json because this module is imported by the
 * renderer, the seeder and the admin API, none of which should load a 114-row table off disk to print
 * one label. They are the same 114 names the Quran page shows.
 */
export const SURAH_NAMES_AR: Readonly<Record<number, string>> = {
  1: "الفاتحة",
  2: "البقرة",
  3: "آل عمران",
  4: "النساء",
  5: "المائدة",
  6: "الأنعام",
  7: "الأعراف",
  8: "الأنفال",
  9: "التوبة",
  10: "يونس",
  11: "هود",
  12: "يوسف",
  13: "الرعد",
  14: "إبراهيم",
  15: "الحجر",
  16: "النحل",
  17: "الإسراء",
  18: "الكهف",
  19: "مريم",
  20: "طه",
  21: "الأنبياء",
  22: "الحج",
  23: "المؤمنون",
  24: "النور",
  25: "الفرقان",
  26: "الشعراء",
  27: "النمل",
  28: "القصص",
  29: "العنكبوت",
  30: "الروم",
  31: "لقمان",
  32: "السجدة",
  33: "الأحزاب",
  34: "سبأ",
  35: "فاطر",
  36: "يس",
  37: "الصافات",
  38: "ص",
  39: "الزمر",
  40: "غافر",
  41: "فصلت",
  42: "الشورى",
  43: "الزخرف",
  44: "الدخان",
  45: "الجاثية",
  46: "الأحقاف",
  47: "محمد",
  48: "الفتح",
  49: "الحجرات",
  50: "ق",
  51: "الذاريات",
  52: "الطور",
  53: "النجم",
  54: "القمر",
  55: "الرحمن",
  56: "الواقعة",
  57: "الحديد",
  58: "المجادلة",
  59: "الحشر",
  60: "الممتحنة",
  61: "الصف",
  62: "الجمعة",
  63: "المنافقون",
  64: "التغابن",
  65: "الطلاق",
  66: "التحريم",
  67: "الملك",
  68: "القلم",
  69: "الحاقة",
  70: "المعارج",
  71: "نوح",
  72: "الجن",
  73: "المزمل",
  74: "المدثر",
  75: "القيامة",
  76: "الإنسان",
  77: "المرسلات",
  78: "النبأ",
  79: "النازعات",
  80: "عبس",
  81: "التكوير",
  82: "الانفطار",
  83: "المطففين",
  84: "الانشقاق",
  85: "البروج",
  86: "الطارق",
  87: "الأعلى",
  88: "الغاشية",
  89: "الفجر",
  90: "البلد",
  91: "الشمس",
  92: "الليل",
  93: "الضحى",
  94: "الشرح",
  95: "التين",
  96: "العلق",
  97: "القدر",
  98: "البينة",
  99: "الزلزلة",
  100: "العاديات",
  101: "القارعة",
  102: "التكاثر",
  103: "العصر",
  104: "الهمزة",
  105: "الفيل",
  106: "قريش",
  107: "الماعون",
  108: "الكوثر",
  109: "الكافرون",
  110: "النصر",
  111: "المسد",
  112: "الإخلاص",
  113: "الفلق",
  114: "الناس",
};

/** «القرآن الكريم — الزمر ٥٣», built from the URL the episode stores. */
export function quranReferenceLabelFromUrl(url: string | null | undefined): string | null {
  const reference = parseQuranReference(url);
  if (!reference) return null;
  return `القرآن الكريم — ${quranReferenceLabel(reference, SURAH_NAMES_AR[reference.surah] ?? "")}`;
}
