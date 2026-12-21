/**
 * What a Quran film's card will actually draw, decided before the row is written.
 *
 * The card draws `content.textAr` verbatim. Seven rows seeded between 15 and 17 December carried the
 * CARD LABEL there instead of the verses - «سورة الماعون، الآيات ١-٧» - with no `quranAyahs`, so each
 * film showed its own title twice and no ayah anywhere. Five of them published before anyone looked
 * at a frame. The render refuses a quran row with no ayahs now, but that refusal only helps a row
 * that has not been rendered yet, and a seed that writes unrenderable rows is a factory that fails
 * silently.
 *
 * So the body is resolved and judged here, at the seed, and it has to be verse: present, non-empty,
 * and not the same string as the title it sits under.
 */

import { deriveQuranAyahsFromBody, type MushafCorpus } from "./verse-gate";

export type QuranFilmAyah = { ayahNumber: number; text: string };

/**
 * Where a row's ayahs came from when the row did not carry them.
 *
 * A row that carries `quranAyahs` and a row whose ayahs were read back out of its body are not the same
 * fact, and a reader later has to be able to tell them apart without guessing. So the derivation is
 * recorded on the row beside the ayahs, naming the field it was read from, the span it matched, and the
 * file it was matched against.
 */
export type QuranFilmBodyDerivation = {
  from: "textAr";
  surahId: number;
  matched: number[];
  corpus: "public/quran/mushaf-hafs.json";
};

export type QuranFilmBody =
  | { ok: true; textAr: string; quranAyahs: QuranFilmAyah[]; derived?: QuranFilmBodyDerivation }
  | { ok: false; reasonAr: string };

/**
 * Text reduced to the words and the numbers, for comparing a body against a title. Diacritics,
 * tatweel, punctuation and the digit system all go, because the card title and the row body are
 * formatted by different formatters upstream: the pair that shipped was «سورة الماعون — الآيات ١-7»
 * over «سورة الماعون، الآيات ١-٧», and a comma, a dash and a Latin seven are not the difference
 * between a verse and a label.
 */
function normalise(text: string): string {
  return text
    .replace(/[\u0640\u064B-\u065F\u0670\u06D6-\u06ED]/g, "")
    .replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[\u060C\u061B\u061F\u2013\u2014\u2015,;:!?.|\-\u00AB\u00BB"]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The body a quran film may be seeded with, or the reason it may not be seeded at all. The reason
 * names the chapter, because "no ayahs" without a number sends the next person to the wrong file.
 */
export function resolveQuranFilmBody(input: {
  surahId: number;
  cardText: string;
  bodyText: string;
  ayahs: unknown;
  /**
   * The repository's mushaf, so a row written before `quranAyahs` existed can have its ayahs read back
   * out of the body it already carries. Omitted, a row with no ayahs is refused - which is what every
   * caller did until 2026-12-21, and why row 2fec6ed1 was refused for a corpus that has the verse.
   */
  corpus?: MushafCorpus | null;
  fromAyah?: unknown;
  toAyah?: unknown;
}): QuranFilmBody {
  const surahId = Number(input.surahId);
  let ayahs = Array.isArray(input.ayahs)
    ? input.ayahs
        .map((ayah) => {
          const record = (ayah ?? {}) as Record<string, unknown>;
          return { ayahNumber: Number(record.ayahNumber) || 0, text: typeof record.text === "string" ? record.text : "" };
        })
        .filter((ayah) => ayah.text.trim().length > 0)
    : [];
  let derived: QuranFilmBodyDerivation | undefined;
  if (ayahs.length === 0) {
    // The row has no list. Read the list out of the body it does have, exactly, against the mushaf.
    if (!input.corpus) {
      return {
        ok: false,
        reasonAr:
          `الصف لا يحمل آيات لسورة رقم ${surahId}، ولم يُمرَّر مصحف ليُشتقّ منها: نص الفيلم سيكون عنوان ` +
          `البطاقة بدل الآية. تحتاج الفتحة آيات السورة، أو مصحفًا يُشتق منها.`,
      };
    }
    const read = deriveQuranAyahsFromBody({
      surahId,
      fromAyah: input.fromAyah,
      toAyah: input.toAyah,
      bodyText: typeof input.bodyText === "string" ? input.bodyText : "",
      corpus: input.corpus,
    });
    if (!read.ok) return { ok: false, reasonAr: read.reasonAr };
    ayahs = read.ayahs;
    derived = { from: "textAr", surahId, matched: read.matched, corpus: "public/quran/mushaf-hafs.json" };
  }
  const bodyText = typeof input.bodyText === "string" ? input.bodyText.trim() : "";
  const cardText = typeof input.cardText === "string" ? input.cardText.trim() : "";
  if (!bodyText) {
    return {
      ok: false,
      reasonAr: `نص فيلم سورة رقم ${surahId} فارغ، والبطاقة كانت ستُعرض بلا آية. تحتاج الفتحة نصًّا قبل كتابة الطلب.`,
    };
  }
  // The defect that started this: a body that IS the title. Compared with the diacritics stripped and
  // the spacing collapsed, because the two strings are formatted by different formatters upstream and
  // only differ by a comma and a dash in the case that shipped.
  if (normalise(bodyText) === normalise(cardText)) {
    return {
      ok: false,
      reasonAr:
        `نص فيلم سورة رقم ${surahId} مطابق لعنوان البطاقة، فالبطاقة ستُظهر العنوان مرتين بلا آية - وهو عيب ` +
        `سُجّل في سبعة أفلام. تحتاج الفتحة آيات السورة لا عنوانها.`,
    };
  }
  return { ok: true, textAr: bodyText, quranAyahs: ayahs, ...(derived ? { derived } : {}) };
}
