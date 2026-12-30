/**
 * A hadith reference, built from the row it names rather than typed beside the text.
 *
 * WHY THIS FILE EXISTS
 *
 * On 30 December 2026 episode 4 of «مع ليل» told the report of the man who killed a hundred people and
 * labelled it «صحيح مسلم — حديث ٢٧٦٦». In the corpus the site actually serves, Muslim 2766 is a hadith
 * about seeking Laylat al-Qadr in the last ten nights; the report the episode tells is Muslim 7008.
 * The label was not invented - it was written from a different edition of the reference, where the
 * Muslim numbering runs several thousand lower. Every label in the repository was written that way,
 * by hand, next to the text, and a label written by hand from a remembered edition cannot be checked
 * by anything.
 *
 * So a reference is a pair - book slug and number - and the label is derived from it. `parse` reads a
 * reference back out of a URL so existing data can be checked, `label` renders it in the form the
 * channel already prints, and `resolve` asks a caller-supplied lookup for the row so a reference that
 * names nothing fails loudly instead of printing a number nobody can find.
 */

export type HadithReference = { bookSlug: string; number: number };

/** The book names the channel prints, in the form its labels already use. */
export const HADITH_BOOK_NAMES_AR: Readonly<Record<string, string>> = {
  bukhari: "صحيح البخاري",
  muslim: "صحيح مسلم",
  abudawud: "سنن أبي داود",
  tirmidhi: "سنن الترمذي",
  nasai: "سنن النسائي",
  ibnmajah: "سنن ابن ماجه",
  muwatta: "موطأ مالك",
  darimi: "سنن الدارمي",
  ahmad: "مسند أحمد",
};

const ARABIC_INDIC = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];

/** The digits the catalogue writes its labels in, so a generated label matches a hand-written one. */
export function arabicIndicDigits(value: number | string): string {
  return String(value).replace(/[0-9]/g, (digit) => ARABIC_INDIC[Number(digit)] ?? digit);
}

/** «صحيح مسلم — حديث ٧٠٠٨», built from the reference. */
export function hadithReferenceLabel(reference: HadithReference): string {
  const name = HADITH_BOOK_NAMES_AR[reference.bookSlug] ?? reference.bookSlug;
  return `${name} — حديث ${arabicIndicDigits(reference.number)}`;
}

/** The site's own page for the reference. A label that names a number must link to that number here. */
export function hadithReferenceUrl(reference: HadithReference): string {
  return `/hadith/${reference.bookSlug}/${reference.number}`;
}

/** The external canonical page, for a reader who wants the print edition. */
export function hadithReferenceExternalUrl(reference: HadithReference): string {
  return `https://sunnah.com/${reference.bookSlug}:${reference.number}`;
}

/**
 * The reference a URL names, or null.
 *
 * Both forms appear in the repository: the site's own `/hadith/<book>/<number>` and sunnah.com's
 * `/<book>:<number>`. A number is read as written, because that is the number the store answers with;
 * the point of parsing is to check it against the store, not to translate between editions.
 */
export function parseHadithReference(url: string | null | undefined): HadithReference | null {
  const value = String(url ?? "").trim();
  if (!value) return null;
  const internal = value.match(/\/hadith\/([a-z]+)\/(\d+)\/?$/i);
  if (internal) return { bookSlug: internal[1].toLowerCase(), number: Number(internal[2]) };
  const external = value.match(/sunnah\.com\/([a-z]+):(\d+)/i);
  if (external) return { bookSlug: external[1].toLowerCase(), number: Number(external[2]) };
  return null;
}

export type HadithRow = { book_slug: string; hadith_number: string | number; text_ar: string; grade_ar?: string | null };

export type ResolvedHadithReference = {
  reference: HadithReference;
  label: string;
  /** True when the row the reference names exists in the store. */
  present: boolean;
  grade: string | null;
  /** The first characters of the row's text, so a caller can show what the number actually resolves to. */
  opening: string;
};

/**
 * Resolve a reference against a lookup that returns the row, or null.
 *
 * The lookup is passed in rather than imported so this module stays pure and the same check runs
 * against the bundled snapshot in a test and against the mirror at runtime.
 */
export function resolveHadithReference(
  reference: HadithReference,
  lookup: (reference: HadithReference) => HadithRow | null,
): ResolvedHadithReference {
  const row = lookup(reference);
  return {
    reference,
    label: hadithReferenceLabel(reference),
    present: Boolean(row),
    grade: row?.grade_ar?.trim() || null,
    opening: String(row?.text_ar ?? "").replace(/\s+/g, " ").trim().slice(0, 120),
  };
}
