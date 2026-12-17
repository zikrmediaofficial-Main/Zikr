/**
 * The source line a hadith page shows, built from the book's own stored source.
 *
 * Why this is not one sentence for the whole site: the corpus has two provenances and they are not
 * evenly spread. Measured against `public.hadiths` on 2026-12-16: 35,301 rows carry a ref naming
 * hadith-api citing sunnah.com, 1,066 carry an Open-Hadith-Data ref, and 3 carry dorar.net refs.
 * Open-Hadith-Data rows exist in five of the nine books (Muslim, Nasa'i, Malik, Darimi, Ahmad) and
 * in four (Bukhari, Tirmidhi, Ibn Majah, Abu Dawud) there are none at all. A single note naming
 * Open-Hadith-Data on every book credited a source four books never had, and carried licence names
 * over 97% of the text those names were never attached to.
 *
 * The licence names therefore travel only where the rows do, and they are carried as the names our
 * seed data records rather than as terms this page asserts. The record is
 * `docs/HADITH_SOURCE_AND_RIGHTS_RECORD_2026-12-12.md`, and we hold no copy of either licence text.
 */

export const OPEN_HADITH_DATA = "Open-Hadith-Data";

export type SourceNoteInput = {
  locale: string;
  /** The book's stored `source` line, or undefined when the page was served from a fallback. */
  source?: string | null;
};

export function hasOpenHadithData(source?: string | null): boolean {
  return typeof source === "string" && source.includes(OPEN_HADITH_DATA);
}

export function hadithSourceNoteText({ locale, source }: SourceNoteInput): string {
  const isEnglish = locale === "en";
  const trimmed = source?.trim();
  if (!trimmed) {
    // A fallback page - the bundled snapshot or the external API - does not carry the book row, so
    // it names both provenances and asserts nothing about licences. The ref on each hadith is what
    // says which source that row came from.
    return isEnglish
      ? "Source: the text on this site comes from hadith-api, which cites sunnah.com, and from Open-Hadith-Data where it applies. Each hadith names the source recorded for it."
      : "المصدر: نص هذا الموقع يأتي من hadith-api الذي ينقل عن sunnah.com، ومن Open-Hadith-Data حيث ينطبق. وكل حديث يذكر المصدر المسجّل له.";
  }
  if (!hasOpenHadithData(trimmed)) {
    return isEnglish ? `Source: ${trimmed}.` : `المصدر: ${trimmed}.`;
  }
  return isEnglish
    ? `Source: ${trimmed}. The Open-Hadith-Data rows are the ones our seed data records under the names ODbL (database) and DbCL (contents); those names are carried from that record and are not asserted over the rest of the text.`
    : `المصدر: ${trimmed}. صفوف Open-Hadith-Data هي ما تسجّله بذرة بياناتنا بالاسمين ODbL لقاعدة البيانات وDbCL للمحتوى، وهما اسمان منقولان من ذلك السجل ولا يُنسبان إلى بقية النص.`;
}
