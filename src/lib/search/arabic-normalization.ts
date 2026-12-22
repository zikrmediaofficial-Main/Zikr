const ARABIC_DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/gu;
const ALEF_VARIANTS = /[أإآٱ]/gu;
const YA_VARIANTS = /[ىئ]/gu;
// The standalone hamza is not a letter a reader distinguishes when searching: «ءادم»
// and «آدم» are the same name, and «قرءان» and «قرآن» are the same book. Left in, the
// Uthmani spelling and the ordinary one normalise to different strings and can never
// match, which is a whole class of missed rows rather than a spelling preference.
const HAMZA = /ء/gu;

/**
 * Search-only normalization. Never use this value for rendering Quran,
 * Hadith, or any source text. It mirrors private.normalize_arabic_search_text
 * in the active Supabase schema.
 */
export function normalizeArabicSearchText(value: string): string {
  return value
    .toLocaleLowerCase("ar")
    .normalize("NFKC")
    .replace(ARABIC_DIACRITICS, "")
    .replace(ALEF_VARIANTS, "ا")
    .replace(YA_VARIANTS, "ي")
    .replace(/ؤ/gu, "و")
    .replace(HAMZA, "")
    .replace(/[ـ\s]+/gu, " ")
    .trim();
}


const ARABIC_INDIC_DIGITS = /[\u0660-\u0669]/gu;
const EXTENDED_ARABIC_INDIC_DIGITS = /[\u06F0-\u06F9]/gu;

/**
 * The fold for comparing a catalogue-owned string with a caller-written one.
 *
 * On 2026-12-20 a layl film silently stopped being a layl film because its row carried
 * «صحيح مسلم — حديث 2766» and the season catalogue carries «صحيح مسلم — حديث ٢٧٦٦»: the comparison was
 * `===`, the digit form differed, the episode lookup returned undefined, and the film fell to the
 * default 60-second ceiling and was then refused for being 90.5 seconds long. One field, one digit
 * form, and the reason reported was length.
 *
 * So this is the shared search fold plus digit normalisation - not a fifth private normaliser. It is
 * for COMPARISON only: never render the result, and it is not the tsvector source. The search fold
 * itself does not grow the digit step here, because that fold is mirrored by
 * private.normalize_arabic_search_text and every stored vector is built from it: adding digits there
 * means rewriting every vector in the database, which is the work that timed out on 2026-12-14 and is
 * why 20261216120000 carries its "do not dispatch" header.
 *
 * Folds digits, tatweel, alef wasla, diacritics and surrounding whitespace. It does not fold ta
 * marbuta or the hamza forms into anything but what the shared fold already does - this adds the one
 * step the search fold is missing, so a comparison cannot fail on presentation alone.
 */
export function foldForCatalogueComparison(value: string | null | undefined): string {
  return normalizeArabicSearchText(String(value ?? ""))
    .replace(ARABIC_INDIC_DIGITS, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(EXTENDED_ARABIC_INDIC_DIGITS, (digit) => String(digit.charCodeAt(0) - 0x06f0));
}

/** True when two strings differ only in presentation the fold above removes. */
export function sameCatalogueValue(left: string | null | undefined, right: string | null | undefined): boolean {
  return foldForCatalogueComparison(left) === foldForCatalogueComparison(right);
}
