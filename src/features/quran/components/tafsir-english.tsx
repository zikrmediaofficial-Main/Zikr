/**
 * The English Al-Mukhtasar passage, drawn with the attribution its permission requires.
 *
 * IslamHouse.com, which runs QuranEnc.com, gave written permission on 13 Dec 2026. One
 * of its terms is absolute: "The source is shown where the text appears: 'Source:
 * QuranEnc.com' with the translation name and its version number." A page that draws the
 * passage without that line breaks the permission, so the passage and the line are drawn
 * by the same component, and a record that cannot carry the line is never rendered at all.
 *
 * The text is stored exactly as published. It is never edited, shortened or reordered,
 * and a passage that explains a group of ayahs is stored in full for each of them, which
 * the same permission allows. A handful of passages arrive wrapped in <p> tags: those tags
 * are markup rather than words, so they are drawn as paragraphs instead of being printed
 * to the reader, and every other character is left where it was.
 */
import type { EnglishTafsirRecord } from "@/features/quran/services/quran-server";

export const QURANENC_SOURCE_NAME = "QuranEnc.com";
export const QURANENC_SOURCE_URL = "https://quranenc.com";

type PublishableEnglishTafsir = EnglishTafsirRecord & {
  text: string;
  name: string;
  version: string;
  source: string;
};

/** True only when the passage can be drawn together with its source line. */
export function englishTafsirIsPublishable(
  record: EnglishTafsirRecord | null | undefined,
): record is PublishableEnglishTafsir {
  if (!record) return false;
  return Boolean(
    record.text?.trim() &&
      record.name?.trim() &&
      record.version?.trim() &&
      record.source?.trim(),
  );
}

/**
 * Splits the published passage into the paragraphs its own markup describes. Nothing is
 * added, removed or reordered: the parts joined back together are the text that arrived,
 * minus the tags themselves.
 */
export function tafsirParagraphs(text: string): string[] {
  const paragraphs = text.split(/<\/?p\s*>/i).filter((part) => part.trim().length > 0);
  return paragraphs.length > 0 ? paragraphs : [text];
}

export function EnglishTafsir({ record }: { record: EnglishTafsirRecord }) {
  if (!englishTafsirIsPublishable(record)) return null;

  const paragraphs = tafsirParagraphs(record.text);
  const sourceLine = `Source: ${record.source}`;

  return (
    <div dir="ltr" className="text-left">
      {paragraphs.map((paragraph, index) => (
        <p
          key={index}
          className={index === 0 ? "text-lg leading-8 text-brand-cream/85" : "mt-4 text-lg leading-8 text-brand-cream/85"}
        >
          {paragraph}
        </p>
      ))}
      <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-t pt-4 text-xs text-muted-foreground">
        <a
          href={record.sourceUrl || QURANENC_SOURCE_URL}
          target="_blank"
          rel="noreferrer"
          className="text-brand-gold underline underline-offset-4"
        >
          {sourceLine}
        </a>
        <span>{record.name}</span>
        <span>Version {record.version}</span>
        {record.retrievedAt ? (
          // "15 December 2026" rather than 12/15/2026: the reader is not mostly American,
          // and a date that can be read as either the twelfth or the fifteenth is a date
          // that will be read wrong by somebody.
          <span>
            Retrieved{" "}
            {new Date(record.retrievedAt).toLocaleDateString("en-GB", {
              day: "numeric",
              month: "long",
              year: "numeric",
            })}
          </span>
        ) : null}
      </div>
    </div>
  );
}
