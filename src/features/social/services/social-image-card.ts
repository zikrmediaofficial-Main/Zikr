/**
 * The still image a Facebook post or a story carries.
 *
 * Why a card and not a photograph: the owner's request of 2027-01-01 is that the image relate to
 * the text and the caption. The only image library this repository owns outright is the background
 * store (media/background-store/plates, 200 plates, every licence recorded in
 * src/features/videos/data/background-store.json), and those are scenery, not illustrations of a
 * subject. So the image is the film's own card - a plate with the post's own words on it - and the
 * plate is chosen from the caption's own subject where the store has one. The pairing is returned
 * with the card so the row can record which plate was used and why, which is what makes "the image
 * relates to the text" checkable rather than a claim.
 *
 * Why libass and not sharp for the text: sharp renders SVG through librsvg, and librsvg does not
 * shape Arabic. Measured 2027-01-01: an SVG with three Arabic lines rendered two glyphs and dropped
 * the rest, with no joining and no right-to-left order. The film pipeline already draws Arabic
 * through libass (the ffmpeg `ass` filter) with the fonts in public/fonts, so the still is drawn the
 * same way and the image looks like the films it sits beside. This module is the pure half: the
 * words, the plate, and the subtitle document. Rendering and upload live in scripts/jobs/social-image.ts.
 */

export type SocialImageFormat = "post" | "story";

export type SocialImageDimensions = { width: number; height: number };

/**
 * A feed image is 4:5, the tallest shape Facebook shows in the feed without cropping, and a story
 * is 9:16. They are different shapes on purpose: Meta refuses a photo that has already been
 * published as a post when it is used in a story ("a photo or video uploaded for a story can not
 * have been used in a previously published post"), so the story is its own image and its own upload,
 * not the post's file sent twice.
 */
export const SOCIAL_IMAGE_DIMENSIONS: Record<SocialImageFormat, SocialImageDimensions> = {
  post: { width: 1080, height: 1350 },
  story: { width: 1080, height: 1920 },
};

/** The site's own palette (tailwind.config.ts brand tokens), so a card is not a new look. */
export const SOCIAL_IMAGE_BRAND = {
  gold: "#C7A86B",
  goldSoft: "#E6D7B3",
  cream: "#F6F0E5",
  mist: "#8FA49F",
  emeraldDeep: "#072E2A",
} as const;

/** ASS wants &HAABBGGRR: alpha, then blue, green, red. Opaque here, so alpha is 00. */
export function assColour(hex: string): string {
  const match = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) throw new Error("Not a six-digit hex colour: " + hex);
  const value = match[1];
  const r = value.slice(0, 2);
  const g = value.slice(2, 4);
  const b = value.slice(4, 6);
  return "&H00" + b.toUpperCase() + g.toUpperCase() + r.toUpperCase();
}

/**
 * Braces open an override block and a backslash starts a tag, so both are removed from text that
 * came from a writer: a stray "{" in a caption would otherwise repaint the rest of the card.
 */
export function escapeAssText(text: string): string {
  return String(text ?? "")
    .replace(/[{}]/g, " ")
    .replace(/\\/g, "/")
    .replace(/\r?\n/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Shorten to whole words. A card that ends mid-word reads as a broken render, and a caption that
 * ends mid-word is worse than a shorter one, so nothing is ever cut inside a word.
 */
export function clipToWords(text: string, maxChars: number): string {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  const limit = Number.isFinite(maxChars) ? Math.max(0, Math.trunc(maxChars)) : 0;
  if (limit === 0) return "";
  if (clean.length <= limit) return clean;
  const head = clean.slice(0, limit);
  const lastSpace = head.lastIndexOf(" ");
  const cut = lastSpace > 0 ? head.slice(0, lastSpace) : "";
  return cut.trim() || clean.slice(0, limit).trim();
}

/**
 * The quoted passage in a written post, if it carries one.
 *
 * buildWrittenPost puts the verified source text in its own paragraph between guillemets, so the
 * passage is a paragraph that is nothing but «...». A quotation inside a sentence is not that: the
 * first card drawn from a real post took the «...» around a story's own title and printed it as the
 * verse, which is the one mistake a card of this kind cannot make. Hence the whole-paragraph rule
 * and a floor of 30 characters, and prose is used when no paragraph qualifies.
 */
export function quotedPassage(body: string): string | null {
  const paragraphs = String(body ?? "").split(/\n\s*\n/);
  for (const paragraph of paragraphs) {
    const match = /^\s*«([^»]{30,400})»\s*$/.exec(paragraph);
    if (match) return match[1].replace(/\s+/g, " ").trim();
  }
  return null;
}

/** The first paragraph of a body, which is where buildWrittenPost puts the hook. */
export function firstParagraph(body: string): string {
  const text = String(body ?? "").trim();
  if (!text) return "";
  const index = text.indexOf("\n\n");
  return (index === -1 ? text : text.slice(0, index)).trim();
}

const ARABIC_INDIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

/** Arabic-Indic to Latin, so a number written either way compares as the same number. */
export function toLatinDigits(value: string): string {
  return String(value ?? "").replace(/[٠-٩]/g, (digit) => String(ARABIC_INDIC_DIGITS.indexOf(digit)));
}

export type VerseLabel = { surah: string | null; ayah: string[] };

/**
 * The surah and ayah a piece of text claims, if it claims one.
 *
 * A Quran card carries a number, and a wrong number on a religious card is the one defect here that
 * cannot be corrected after the fact: it is read, believed and shared. The corpus rows state the
 * reference themselves ("القرآن الكريم — سورة الجمعة، الآية ٥"), so a label that did not come from
 * that row is a label nobody checked - the writer's, or a position in a list.
 */
export function verseLabelIn(text: string): VerseLabel | null {
  const value = String(text ?? "");
  // «الآية» is singular and «الآيات» plural; both are followed by the number.
  const ayah = /الآي(?:ة|ات)?\s*([٠-٩0-9]+)(?:\s*[-–—]\s*([٠-٩0-9]+))?/.exec(value);
  const surah = /سورة\s+([\u0621-\u064A]+(?:\s+(?:آل|ال)?[\u0621-\u064A]+)?)/.exec(value);
  if (!ayah && !surah) return null;
  const numbers = ayah ? [ayah[1], ayah[2]].filter((part): part is string => Boolean(part)).map(toLatinDigits) : [];
  return {
    surah: surah ? surah[1].replace(/\s+/g, " ").trim() : null,
    ayah: numbers,
  };
}

function normalizeSurahName(name: string | null): string | null {
  if (!name) return null;
  return stripArabicMarks(name).replace(/^سورة\s+/, "").replace(/\s+/g, " ").trim();
}

/**
 * Refuse to draw a verse card whose label the source row does not confirm.
 *
 * Called with the title about to be drawn and the reference the passage came from. A title with no
 * label draws nothing to check; a title with one must find the same surah and the same ayah in the
 * row's own reference. Measured on 2027-01-01, a card labelled «سورة الذاريات — الآية ٦٠» would have
 * carried Adh-Dhariyat 56, and nothing in the render compared the two.
 */
export function assertVerseLabelMatchesSource(input: { title: string; reference?: string | null }): void {
  const inTitle = verseLabelIn(input.title);
  if (!inTitle) return;
  const inSource = verseLabelIn(String(input.reference ?? ""));
  if (!inSource) {
    throw new Error(
      "The card would draw a verse label the source row does not state, so the number could not be checked: " + input.title,
    );
  }
  const titleSurah = normalizeSurahName(inTitle.surah);
  const sourceSurah = normalizeSurahName(inSource.surah);
  if (titleSurah && sourceSurah && titleSurah !== sourceSurah) {
    throw new Error("The card's surah does not match the source row: " + titleSurah + " vs " + sourceSurah);
  }
  if (inTitle.ayah.length && inSource.ayah.length && inTitle.ayah.join("-") !== inSource.ayah.join("-")) {
    throw new Error("The card's ayah does not match the source row: " + inTitle.ayah.join("-") + " vs " + inSource.ayah.join("-"));
  }
  if (!inSource.ayah.length || !inSource.surah) {
    throw new Error("The source row's reference does not state both the surah and the ayah, so the card's label is unverified.");
  }
}

/**
 * A card's label is metadata, and metadata is written in Latin digits.
 *
 * The owner's decision, 2027-01-01: «سورة الذاريات — الآية 56», not «… ٥٦». A reference has to be
 * readable one way - ٥ is an oval at card size and reads as ٠, which is how a card carrying
 * Adh-Dhariyat 56 was read as 60 by a native reader. Scripture is not metadata: the passage keeps its
 * own script and its own numerals, and nothing here touches the body of the card.
 */
export function labelInLatinDigits(text: string): string {
  return toLatinDigits(String(text ?? ""));
}

export type SocialImageCard = {
  kicker: string;
  title: string;
  body: string;
  footer: string;
  /** The quoted source passage is drawn in Amiri, the Quran face; prose in Noto Naskh. */
  quote: boolean;
};

const POST_BODY_CHARS = 210;
const STORY_BODY_CHARS = 260;
const TITLE_CHARS = 92;

/**
 * The four lines a card draws, from the post the writer already produced. Nothing is invented here:
 * every line is either the post's title, its verified quotation, its hook, or the site's own name.
 */
export function socialImageCardText(input: {
  title: string;
  body: string;
  kicker?: string | null;
  footer: string;
  format: SocialImageFormat;
  /** The corpus row's own reference, when the caller has one: it is what a verse label is checked against. */
  reference?: string | null;
}): SocialImageCard {
  assertVerseLabelMatchesSource({ title: input.title, reference: input.reference });
  const quote = quotedPassage(input.body);
  const prose = firstParagraph(input.body);
  const bodySource = quote ?? prose;
  const bodyLimit = input.format === "story" ? STORY_BODY_CHARS : POST_BODY_CHARS;
  return {
    kicker: clipToWords(input.kicker ?? "", 48),
    // The title is the card's label, so its numerals are Latin. The body below is not: it is the
    // passage itself and keeps the script it came in.
    title: clipToWords(labelInLatinDigits(input.title), TITLE_CHARS),
    body: clipToWords(bodySource, bodyLimit),
    footer: clipToWords(input.footer, 64),
    quote: Boolean(quote),
  };
}

/**
 * The subtitle document one frame is drawn from. A single event, right-aligned and bottom-anchored,
 * because the block has to move as one when a title runs to two lines: four independently anchored
 * events overlap as soon as one of them wraps.
 */
export function buildSocialImageAss(card: SocialImageCard, format: SocialImageFormat): string {
  const { width: w, height: h } = SOCIAL_IMAGE_DIMENSIONS[format];
  const titleSize = Math.round(h * 0.042);
  const bodySize = Math.round(h * (card.quote ? 0.036 : 0.031));
  const kickerSize = Math.round(h * 0.016);
  const footSize = Math.round(h * 0.017);
  const marginX = Math.round(w * 0.085);
  const marginV = Math.round(h * 0.075);
  const bodyFont = card.quote ? "Amiri" : "Noto Naskh Arabic";
  const lines: string[] = [];
  if (card.kicker) {
    lines.push("{\\fs" + kickerSize + "\\c" + assColour(SOCIAL_IMAGE_BRAND.gold) + "\\b0}" + escapeAssText(card.kicker));
  }
  lines.push("{\\fs" + titleSize + "\\c" + assColour(SOCIAL_IMAGE_BRAND.cream) + "\\b1}" + escapeAssText(card.title));
  if (card.body) {
    lines.push("{\\fs" + bodySize + "\\c" + assColour(SOCIAL_IMAGE_BRAND.goldSoft) + "\\b0\\fn" + bodyFont + "}" + escapeAssText(card.body));
  }
  lines.push("{\\fs" + footSize + "\\c" + assColour(SOCIAL_IMAGE_BRAND.mist) + "\\b0}" + escapeAssText(card.footer));
  const event = lines.join("\\N\\N");
  return [
    "[Script Info]",
    "ScriptType: v4.00+",
    "PlayResX: " + w,
    "PlayResY: " + h,
    "WrapStyle: 0",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    // Alignment 3 is bottom-right: Arabic reads right to left, so the block sits on the right margin.
    "Style: Card,Noto Kufi Arabic," + titleSize + "," + assColour(SOCIAL_IMAGE_BRAND.cream) + "," +
      assColour(SOCIAL_IMAGE_BRAND.cream) + ",&H90000000,&H60000000,0,0,0,0,100,100,0,0,1,3,2,3," +
      marginX + "," + marginX + "," + marginV + ",1",
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    "Dialogue: 0,0:00:00.00,0:00:10.00,Card,,0,0,0,," + event,
    "",
  ].join("\n");
}

/**
 * The scrim under the words. Plates are scenery and the middle of one is often the brightest part
 * of the frame, so the text sits on a gradient that is light at the top, clears in the middle and
 * darkens at the foot rather than on a flat wash that would grey the whole picture.
 */
export function buildSocialImageScrimSvg(format: SocialImageFormat): string {
  const { width: w, height: h } = SOCIAL_IMAGE_DIMENSIONS[format];
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '">',
    "  <defs>",
    '    <linearGradient id="scrim" x1="0" y1="0" x2="0" y2="1">',
    '      <stop offset="0%" stop-color="' + SOCIAL_IMAGE_BRAND.emeraldDeep + '" stop-opacity="0.55"/>',
    '      <stop offset="38%" stop-color="' + SOCIAL_IMAGE_BRAND.emeraldDeep + '" stop-opacity="0.18"/>',
    '      <stop offset="62%" stop-color="#03110F" stop-opacity="0.62"/>',
    '      <stop offset="100%" stop-color="#03110F" stop-opacity="0.92"/>',
    "    </linearGradient>",
    "  </defs>",
    '  <rect width="100%" height="100%" fill="url(#scrim)"/>',
    "</svg>",
  ].join("\n");
}

export type BackgroundPlate = {
  id: string;
  path: string;
  topic: string;
  family: string;
  licence: string;
};

/**
 * The words a plate can be found by. Keys are plate path tokens, values are the Arabic words whose
 * presence in a caption makes that scenery the right scenery. Deliberately small and literal: a
 * wrong match is worse than no match, because the fallback (the post's own topic family) is always
 * defensible, while a sea behind a hadith about debt is a picture that argues with the text.
 */
export const PLATE_SUBJECT_WORDS: Record<string, string[]> = {
  shore: ["البحر", "بحر", "الساحل", "ساحل", "الشاطئ", "شاطئ", "الموج", "موج", "السفينة", "سفينة"],
  water: ["الماء", "ماء", "الغيث", "غيث", "الوادي", "وادي"],
  river: ["النهر", "نهر", "الجداول", "جدول"],
  well: ["البئر", "بئر", "السقاية", "سقاية"],
  desert: ["الصحراء", "صحراء", "الرمال", "رمل", "الكثبان", "كثبان", "البادية"],
  mountain: ["الجبل", "جبل", "الجبال", "جبال", "الطور", "طور", "الصخر", "صخر"],
  cave: ["الكهف", "كهف", "الغار", "غار"],
  forest: ["الشجر", "شجرة", "الأشجار", "الغابة", "غابة", "الظل", "ظلال"],
  orchard: ["البستان", "بستان", "الجنة", "جنات", "النخل", "نخيل", "الزرع", "زرع"],
  mosque: ["المسجد", "مسجد", "الصلاة", "صلاة", "المحراب", "محراب", "المصلى", "القبلة"],
  courtyard: ["الدار", "دار", "البيت", "بيت", "الساحة", "ساحة", "الفناء", "فناء", "الحوش", "الوالدين", "الوالد", "الوالدة", "الأم", "الأب", "الأسرة", "أهله", "أهلك"],
  room: ["الغرفة", "غرفة", "المجلس", "مجلس", "الفراش", "السرير", "النوم", "ينام"],
  interior: ["البيت", "الغرفة", "المجلس", "البيت"],
  street: ["الطريق", "طريق", "الشارع", "شارع", "السوق", "سوق", "الدرب", "درب"],
  market: ["السوق", "سوق", "التجارة", "بيع", "شراء", "الدينار", "الدرهم"],
  ruins: ["القرية", "قرية", "الديار", "ديار", "الأطلال", "أطلال", "الهجرة", "هجرة"],
  field: ["الحقل", "حقل", "الزرع", "الحرث", "البستان"],
  gate: ["الباب", "باب", "المدخل", "مدخل", "العتبة", "عتبة"],
  doorway: ["الباب", "باب", "المدخل", "مدخل"],
  harbour: ["الميناء", "ميناء", "السفينة", "سفينة", "الساحل"],
  rooftop: ["السطح", "سطح", "السماء", "سماء", "النجوم", "نجوم"],
  window: ["النافذة", "نافذة", "الشباك", "شباك"],
  niche: ["المحراب", "محراب", "المصباح", "مصباح", "القنديل", "قنديل"],
  valley: ["الوادي", "وادي", "البطحاء"],
  sky: ["السماء", "سماء", "السحاب", "سحاب", "الغيوم", "غيوم", "النجوم", "نجوم"],
  moon: ["القمر", "قمر", "البدر", "بدر", "الهلال", "هلال"],
  night: ["الليل", "ليل", "الظلام", "ظلام", "السحر", "العشاء", "النوم", "ينام"],
  dawn: ["الفجر", "فجر", "الصبح", "صبح", "الشفق", "السحر", "الإشراق"],
  morning: ["الصباح", "صباح", "البكور", "الضحى"],
  rain: ["المطر", "مطر", "الغيث", "غيث", "الرحمة", "السماء"],
  tent: ["الخيمة", "خيمة", "السفر", "سفر", "الرحلة", "رحلة"],
};

/**
 * The corpus is fully vocalised, so a keyword never matches the text as written: "اللَّيْلِ" and
 * "الليل" are the same word with the marks removed. Tatweel goes too, because a stretched word is
 * still that word.
 */
export function stripArabicMarks(text: string): string {
  return String(text ?? "").replace(/[\u064B-\u0652\u0670\u06D6-\u06ED\u0640]/g, "");
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Whether a caption says this word, as a word.
 *
 * Substring matching is wrong here and the first story card proved it: "جليلة" contains "ليل", so a
 * verse about glorifying God was given a night scene. So the match must end at a word end, and may
 * start at a word start or after a single attached prefix letter (و ف ب ل ك), which is how Arabic
 * joins a conjunction to a word.
 */
export function containsArabicWord(text: string, word: string): boolean {
  const haystack = stripArabicMarks(text);
  const needle = stripArabicMarks(word);
  if (!needle) return false;
  const pattern = new RegExp("(?:^|[^\\p{L}]|[وفبلك])" + escapeRegExp(needle) + "(?![\\p{L}])", "u");
  return pattern.test(haystack);
}

/** Plate tokens are the words in the file name, which is how the store names its scenery. */
export function plateTokens(plate: { path: string }): string[] {
  const file = String(plate.path ?? "").split("/").pop() ?? "";
  return file.replace(/\.(jpg|jpeg|png)$/i, "").split("-").map((token) => token.toLowerCase()).filter(Boolean);
}

function fnv1a(seed: string): number {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export type PlateChoice = {
  plate: BackgroundPlate;
  /** The scenery the caption asked for, or null when the post named none. */
  subject: string | null;
  /** The word in the caption that asked for it, kept so the pairing can be read back. */
  matchedWord: string | null;
  reason: "subject" | "topic" | "any";
};

/**
 * Pick the plate a caption's own words point at, and say why.
 *
 * Order: a subject the caption names, then the post's topic family, then anything in the store. The
 * draw inside a pool is a hash of the seed, so the same post always gets the same picture (a retry
 * does not change the image under a caption) while different posts spread across the pool instead of
 * landing on the same plate every day - which is the failure the store's own notes call "clay again".
 */
export function chooseImagePlate(input: {
  text: string;
  kind?: string | null;
  plates: readonly BackgroundPlate[];
  seed: string;
}): PlateChoice | null {
  const pool = input.plates.filter((plate) => plate && typeof plate.path === "string" && plate.path.trim());
  if (pool.length === 0) return null;
  const text = String(input.text ?? "");
  for (const [token, words] of Object.entries(PLATE_SUBJECT_WORDS)) {
    const matchedWord = words.find((word) => word && containsArabicWord(text, word));
    if (!matchedWord) continue;
    const candidates = pool.filter((plate) => plateTokens(plate).includes(token));
    if (candidates.length === 0) continue;
    return {
      plate: candidates[fnv1a(input.seed + ":" + token) % candidates.length],
      subject: token,
      matchedWord,
      reason: "subject",
    };
  }
  const topic = String(input.kind ?? "").trim().toLowerCase();
  const topicPool = topic ? pool.filter((plate) => String(plate.topic ?? "").toLowerCase() === topic) : [];
  if (topicPool.length > 0) {
    return {
      plate: topicPool[fnv1a(input.seed + ":topic") % topicPool.length],
      subject: null,
      matchedWord: null,
      reason: "topic",
    };
  }
  return { plate: pool[fnv1a(input.seed + ":any") % pool.length], subject: null, matchedWord: null, reason: "any" };
}

/** Where the card's footer points. Our own site only: a card is not a place for a third-party link. */
export function socialImageFooter(siteUrl: string | undefined | null): string {
  if (!siteUrl) return "ZIKR";
  try {
    const host = new URL(siteUrl).host;
    return host ? "ZIKR · " + host : "ZIKR";
  } catch {
    return "ZIKR";
  }
}
