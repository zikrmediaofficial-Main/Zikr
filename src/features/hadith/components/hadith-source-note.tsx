/**
 * Where the hadith on this page came from, said plainly, for the reader.
 *
 * The hadith database was seeded from Open-Hadith-Data, which is released under the Open Database
 * License (ODbL) for the database and the Database Contents License (DbCL) for the contents. Both
 * require the source to be credited where the content is shown. Until this component existed the
 * only place the source string appeared was inside the JSON files, where no reader ever sees it.
 *
 * The share-alike part is a decision the owner made on 2026-12-12 and it is recorded in
 * docs/HADITH_SOURCE_AND_RIGHTS_RECORD_2026-12-12.md: the derived database we publish is offered
 * under the same ODbL terms rather than kept closed, because publishing it is what the offline
 * feature depends on. If that decision ever changes, this line changes with it, and the two must
 * not drift apart.
 */
export function HadithSourceNote({ locale }: { locale: string }) {
  const isEnglish = locale === "en";
  return (
    <p
      className="mx-auto max-w-2xl pt-6 text-center text-xs leading-relaxed text-brand-emeraldDeep/55"
      // The attribution is required by the licence, so it is not decorative: a screen reader
      // should read it as a note about the page's content, not as part of the hadith text.
      role="note"
      aria-label={isEnglish ? "Source and licence" : "المصدر والترخيص"}
    >
      {isEnglish
        ? "Source: Open-Hadith-Data, database under ODbL and contents under DbCL. This derived database is published under the same ODbL terms."
        : "المصدر: Open-Hadith-Data، قاعدة البيانات بموجب ODbL والمحتوى بموجب DbCL، وهذه القاعدة المشتقّة منشورة بالشروط نفسها."}
    </p>
  );
}
