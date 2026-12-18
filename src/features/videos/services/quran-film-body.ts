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

export type QuranFilmAyah = { ayahNumber: number; text: string };

export type QuranFilmBody =
  | { ok: true; textAr: string; quranAyahs: QuranFilmAyah[] }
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
}): QuranFilmBody {
  const surahId = Number(input.surahId);
  const ayahs = Array.isArray(input.ayahs)
    ? input.ayahs
        .map((ayah) => {
          const record = (ayah ?? {}) as Record<string, unknown>;
          return { ayahNumber: Number(record.ayahNumber) || 0, text: typeof record.text === "string" ? record.text : "" };
        })
        .filter((ayah) => ayah.text.trim().length > 0)
    : [];
  if (ayahs.length === 0) {
    return {
      ok: false,
      reasonAr:
        `لا آيات لسورة رقم ${surahId} في المستودع، فلا يمكن تصويرها: نص الفيلم سيكون عنوان البطاقة بدل الآية. ` +
        `تحتاج الفتحة نصًّا موثوقًا لهذه السورة قبل أن يُكتب الطلب.`,
    };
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
  return { ok: true, textAr: bodyText, quranAyahs: ayahs };
}
