import { hadithSourceNoteText } from "./hadith-source-note-text";

/**
 * Where the hadith on this page came from, said plainly, for the reader.
 *
 * The sentence is per book, because the corpus is. The book row carries its own `source`, and this
 * component renders that string plus, only where the book actually holds Open-Hadith-Data rows, the
 * licence names our seed data records for them. The reasoning and the measured split live in
 * `hadith-source-note-text.ts` and in `docs/HADITH_SOURCE_AND_RIGHTS_RECORD_2026-12-12.md`.
 *
 * The record's decision about the share-alike (2026-12-12: the derived database we publish is
 * offered under the same ODbL terms rather than kept closed) still stands and is unaffected by this
 * change; what changed is that the note no longer asserts the names over books that never held those
 * rows. If that decision ever changes, the record and this line change together and must not drift.
 */
export function HadithSourceNote({ locale, source }: { locale: string; source?: string | null }) {
  const isEnglish = locale === "en";
  return (
    <p
      className="mx-auto max-w-2xl pt-6 text-center text-xs leading-relaxed text-brand-emeraldDeep/55"
      // The attribution is required where it applies, so it is not decorative: a screen reader
      // should read it as a note about the page's content, not as part of the hadith text.
      role="note"
      aria-label={isEnglish ? "Source and licence" : "المصدر والترخيص"}
    >
      {hadithSourceNoteText({ locale, source })}
    </p>
  );
}
