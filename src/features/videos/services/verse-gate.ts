/**
 * What the card draws, measured against the mushaf in this repository.
 *
 * This is the producer the verse gate was specified without. The gate itself
 * (`video-auto-approval.ts`) reads `content.autoApprovalVerseCheck` and refuses
 * anything that is not `match`; until this file existed, nothing wrote it, so
 * switching `VIDEO_AUTO_APPROVAL` on refused every film at verses with
 * "not measured". A refusal that is always on is not a gate, it is an outage.
 *
 * WHAT IT READS, and this is the whole design. The card draws `content.textAr`
 * verbatim (the card body in template-video-automation.ts), so that field - or,
 * when the render recorded it, the exact string the render handed the card
 * (`content.render.cardText`) - is what gets measured. It never reads the
 * request's narration (`content.text`, `script`, `prompt`), and it never
 * compares the request to the database row the text was copied from. That
 * comparison measures the clipboard: it passes exactly when the copy was
 * faithful, which is the case this gate does not need to catch.
 *
 * The two defects it exists for, both shipped:
 *
 *  - Seven khatmah rows seeded 15-17 December carried the CARD LABEL in
 *    `textAr` - «سورة الماعون، الآيات ١-٧» - with no `quranAyahs`, so each film
 *    showed its own title twice and no ayah anywhere. Five of them published
 *    before anyone looked at a frame.
 *  - An adhkar row reached the render on 19 December with `textAr`, `text` and
 *    `prompt` all empty. The card drew nothing and the narration fell back to
 *    the request's description, so a ten-second film went out saying «فيديو آلي
 *    لذكر مأثور...» (JuOV5ssu4KA).
 *
 * A gate that reads the card's own field refuses the first, because a label is
 * not a verse. The second is refused because a row that carries no body at all
 * has nothing to measure - and a gate that cannot measure refuses.
 *
 * WHAT IT COMPARES AGAINST: `public/quran/mushaf-hafs.json` - Tanzil Uthmani
 * v1.1, 6236 ayahs, the file `quran-server.ts` serves to readers - not the
 * `quran_ayahs` row the text was copied from. The comparison uses the project's
 * own comparison normalisation (`comparableSourceText`: NFC, no zero-width
 * characters, no diacritics, single spaces, wording preserved) and compares
 * words in order, so a missing tashkeel is not a wrong ayah and a changed
 * letter is.
 *
 * THE LIMIT, and it has to be stated wherever this is read: THIS VERIFIES THE
 * TEXT, NOT THE RECITATION. If the audio is swapped, or the recording recites a
 * different passage under the same card, this will not notice. The answer to
 * that is re-running the aligner (`quran-alignment-check.ts` compares the heard
 * words to this same mushaf), not a text gate pretending to be an audio gate.
 * Nor does it read pixels: a card that fails to draw a string it was given is
 * outside what any string comparison can see. What it does read is the string
 * the render handed the card, which is as close to the drawn card as a
 * comparison can stand.
 */
import { getSurahName } from "../../quran/utils/surah-names";
import {
  comparableSourceText,
  comparableSourceTextPreservingMarks,
} from "./video-source-text-gate";

export type VerseGateState = "match" | "mismatch" | "not_measured";

/** The shape `video-auto-approval.ts` reads out of `content.autoApprovalVerseCheck`. */
export type VerseGateCheck = { state: VerseGateState; detail: string };

/** One row of the repository's mushaf, as the file holds it. */
export type MushafAyahRow = {
  surah_id?: unknown;
  ayah_number?: unknown;
  text_ar?: unknown;
  text_uthmani?: unknown;
};

export type MushafCorpus = {
  ayah(surahId: number, ayahNumber: number): string | null;
  ayahCount(surahId: number): number;
};

export const MUSHAF_PUBLIC_PATH = "public/quran/mushaf-hafs.json";
export const MUSHAF_EXPECTED_AYAHS = 6236;

/**
 * The mushaf, keyed for lookup. It throws on a row count that is not the
 * corpus's own, because a truncated file would silently turn every film into
 * "the ayah is not in the mushaf" - the right refusal for the wrong reason, and
 * one nobody would chase.
 */
export function buildMushafCorpus(
  rows: readonly MushafAyahRow[]
): MushafCorpus {
  if (!Array.isArray(rows) || rows.length !== MUSHAF_EXPECTED_AYAHS) {
    throw new Error(
      `the mushaf corpus is invalid: expected ${MUSHAF_EXPECTED_AYAHS} ayahs, received ${Array.isArray(rows) ? rows.length : 0}`
    );
  }
  const bySurah = new Map<number, Map<number, string>>();
  for (const row of rows) {
    const surahId = Number(row.surah_id);
    const ayahNumber = Number(row.ayah_number);
    const text =
      typeof row.text_uthmani === "string" && row.text_uthmani.trim()
        ? row.text_uthmani
        : typeof row.text_ar === "string"
          ? row.text_ar
          : "";
    if (
      !Number.isInteger(surahId) ||
      !Number.isInteger(ayahNumber) ||
      !text.trim()
    ) {
      continue;
    }
    const ayahs = bySurah.get(surahId) ?? new Map<number, string>();
    ayahs.set(ayahNumber, text);
    bySurah.set(surahId, ayahs);
  }
  return {
    ayah: (surahId, ayahNumber) =>
      bySurah.get(surahId)?.get(ayahNumber) ?? null,
    ayahCount: surahId => bySurah.get(surahId)?.size ?? 0,
  };
}

/** The basmala in the words the comparison sees, so it can be recognised in any vocalisation. */
const BASMALA_WORDS = comparableSourceText("بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ").split(" ");

/**
 * The ayah as a reader sees it. The file carries the basmala at the head of the
 * first ayah of every chapter except At-Tawbah, and the reader strips it before
 * display (`getDisplayedLocalArabicText` in quran-server.ts); the database's
 * `quran_ayahs` rows do not carry it at all, so a comparison that kept it would
 * refuse ayah 1 of every chapter in the corpus.
 */
function displayedAyahText(
  surahId: number,
  ayahNumber: number,
  raw: string
): string {
  if (ayahNumber !== 1 || surahId === 1 || surahId === 9) return raw;
  const textWords = comparableSourceText(raw).split(" ");
  const opensWithBasmala =
    textWords.length > BASMALA_WORDS.length &&
    textWords.slice(0, BASMALA_WORDS.length).join(" ") ===
      BASMALA_WORDS.join(" ");
  return opensWithBasmala
    ? textWords.slice(BASMALA_WORDS.length).join(" ")
    : raw;
}

function words(text: string): string[] {
  const normalised = comparableSourceText(text);
  return normalised ? normalised.split(" ") : [];
}

function exactWords(text: string): string[] {
  const normalised = comparableSourceTextPreservingMarks(text);
  return normalised ? normalised.split(" ") : [];
}

/** Where `needle` sits in `haystack` at or after `from`, or -1. Word equality, in order. */
function findWordRun(
  haystack: readonly string[],
  needle: readonly string[],
  from: number
): number {
  if (!needle.length) return -1;
  outer: for (
    let i = Math.max(0, from);
    i + needle.length <= haystack.length;
    i += 1
  ) {
    for (let j = 0; j < needle.length; j += 1) {
      if (haystack[i + j] !== needle[j]) continue outer;
    }
    return i;
  }
  return -1;
}

/** How many of a chapter's ayahs appear anywhere on the card, for the refusal's own detail. */
function countChapterAyahsOnCard(
  surahId: number,
  ayahCount: number,
  cardWords: readonly string[],
  corpus: MushafCorpus
): number {
  let found = 0;
  for (let ayahNumber = 1; ayahNumber <= ayahCount; ayahNumber += 1) {
    const raw = corpus.ayah(surahId, ayahNumber);
    if (raw === null) continue;
    const target = words(displayedAyahText(surahId, ayahNumber, raw));
    if (target.length && findWordRun(cardWords, target, 0) >= 0) found += 1;
  }
  return found;
}

function snippet(text: string, limit = 80): string {
  const collapsed = text.replace(/\s+/gu, " ").trim();
  return collapsed.length > limit ? `${collapsed.slice(0, limit)}…` : collapsed;
}

export type QuranCardCheckInput = {
  surahId: number;
  fromAyah?: number | null;
  toAyah?: number | null;
  /** The string the card draws: `content.render.cardText` or `content.textAr`. */
  cardText: string;
  /** The row's own ayah list, which the render breaks its pages on. */
  quranAyahs?: readonly { ayahNumber: number; text: string }[];
  corpus: MushafCorpus;
};

/**
 * A Quran film's card against the mushaf. Names the surah and the ayah whenever
 * it refuses, because "no verse" without a number sends the next person to the
 * wrong row.
 */
export function checkQuranCard(input: QuranCardCheckInput): VerseGateCheck {
  const { corpus } = input;
  const surahId = Number(input.surahId);
  if (!Number.isInteger(surahId) || surahId < 1 || surahId > 114) {
    return {
      state: "not_measured",
      detail: `the row does not name a surah (surahId ${String(input.surahId)})`,
    };
  }
  const name = getSurahName(surahId) || `السورة ${surahId}`;
  const ayahCount = corpus.ayahCount(surahId);
  if (!ayahCount) {
    return {
      state: "not_measured",
      detail: `سورة ${name} (${surahId}) is not in the repository's mushaf`,
    };
  }
  const requestedFrom = Number(input.fromAyah);
  const requestedTo = Number(input.toAyah);
  const fromAyah =
    Number.isInteger(requestedFrom) && requestedFrom > 0 ? requestedFrom : 1;
  const toAyah =
    Number.isInteger(requestedTo) && requestedTo > 0 ? requestedTo : ayahCount;
  if (fromAyah > toAyah || toAyah > ayahCount) {
    return {
      state: "not_measured",
      detail: `the row's ayah window ${fromAyah}-${toAyah} is outside سورة ${name} (${surahId}), which has ${ayahCount} ayahs`,
    };
  }
  const cardText = typeof input.cardText === "string" ? input.cardText : "";
  const cardWords = words(cardText);
  if (!cardWords.length) {
    return {
      state: "not_measured",
      detail: `the card has no body for سورة ${name} (${surahId}:${fromAyah}-${toAyah}): textAr is empty and the render drew nothing`,
    };
  }

  // The row's own ayah list first: the render breaks its pages between these,
  // so an entry that is not the mushaf's text draws a page that is not the verse
  // even when the body as a whole is right.
  for (const ayah of input.quranAyahs ?? []) {
    const ayahNumber = Number(ayah?.ayahNumber);
    if (
      !Number.isInteger(ayahNumber) ||
      ayahNumber < fromAyah ||
      ayahNumber > toAyah
    ) {
      continue;
    }
    const expected = corpus.ayah(surahId, ayahNumber);
    if (expected === null) continue;
    const got = words(String(ayah?.text ?? "")).join(" ");
    // Either shape is the verse: the row may carry the ayah as the database
    // holds it, or as the file does with the basmala on the first ayah.
    const accepted = new Set([
      words(displayedAyahText(surahId, ayahNumber, expected)).join(" "),
      words(expected).join(" "),
    ]);
    if (!accepted.has(got)) {
      return {
        state: "mismatch",
        detail: `سورة ${name} (${surahId}) ayah ${ayahNumber}: the row's own ayah text is not the mushaf's - «${snippet(String(ayah?.text ?? ""), 40)}»`,
      };
    }
  }

  const missing: number[] = [];
  let cursor = 0;
  let exact = true;
  const exactCardWords = exactWords(cardText);
  let exactCursor = 0;
  for (let ayahNumber = fromAyah; ayahNumber <= toAyah; ayahNumber += 1) {
    const raw = corpus.ayah(surahId, ayahNumber);
    if (raw === null) {
      missing.push(ayahNumber);
      continue;
    }
    const displayed = displayedAyahText(surahId, ayahNumber, raw);
    const target = words(displayed);
    if (!target.length) continue;
    const at = findWordRun(cardWords, target, cursor);
    if (at < 0) {
      missing.push(ayahNumber);
      continue;
    }
    cursor = at + target.length;
    const exactTarget = exactWords(displayed);
    const exactAt = findWordRun(exactCardWords, exactTarget, exactCursor);
    if (exactAt < 0) {
      exact = false;
    } else {
      exactCursor = exactAt + exactTarget.length;
    }
  }

  const total = toAyah - fromAyah + 1;
  if (missing.length) {
    // A row can declare a narrower window than the film it makes - the khatmah
    // label rows declared one ayah under a title naming three - so the refusal
    // also counts the chapter. "0 of 3" says the card holds no verse at all;
    // "1 of 1" alone reads as a missing line rather than a missing chapter.
    const chapterOnCard = countChapterAyahsOnCard(
      surahId,
      ayahCount,
      cardWords,
      corpus
    );
    const chapterNote =
      fromAyah === 1 && toAyah === ayahCount
        ? ""
        : ` The card carries ${chapterOnCard} of the chapter's ${ayahCount} ayahs.`;
    return {
      state: "mismatch",
      detail: `سورة ${name} (${surahId}:${fromAyah}-${toAyah}): ${missing.length} of ${total} ayahs are not on the card - the first is ayah ${missing[0]}. The card draws «${snippet(cardText)}».${chapterNote}`,
    };
  }
  return {
    state: "match",
    detail: `${total} of ${total} ayahs of سورة ${name} (${surahId}:${fromAyah}-${toAyah}) matched Tanzil Uthmani${exact ? "" : ", the same words with different diacritics"}`,
  };
}

export type HadithCardCheckInput = {
  /** The string the card draws: `content.render.cardText` or `content.textAr`. */
  cardText: string;
  /** `hadiths.text_ar` for the row the film names. */
  libraryText: string;
  ref: string;
  gradeAr: string;
};

/**
 * A hadith film's card against the library row it names.
 *
 * The card draws the matn, not the whole report: `hadithCardText` strips the
 * chain of narration before the text reaches the card, so the card's words are
 * a run of the library's words rather than all of them. A run that is not in
 * the library at all is a different hadith on the card, which is the failure
 * this catches. A missing reference or a missing grade is not a match either: a
 * film that cannot say where its hadith comes from has not been measured, and
 * `not_measured` refuses exactly like `mismatch`.
 */
export function checkHadithCard(input: HadithCardCheckInput): VerseGateCheck {
  const libraryText =
    typeof input.libraryText === "string" ? input.libraryText : "";
  const ref = typeof input.ref === "string" ? input.ref.trim() : "";
  const gradeAr = typeof input.gradeAr === "string" ? input.gradeAr.trim() : "";
  if (!libraryText.trim()) {
    return {
      state: "not_measured",
      detail: "the hadith row carries no text to compare the card against",
    };
  }
  if (!ref) {
    return {
      state: "not_measured",
      detail:
        "the hadith row carries no reference, so the card cannot be traced to a report",
    };
  }
  if (!gradeAr) {
    return {
      state: "not_measured",
      detail: `the hadith row (${ref}) carries no recorded grade`,
    };
  }
  const cardWords = words(input.cardText);
  if (!cardWords.length) {
    return {
      state: "not_measured",
      detail: `the card has no body for the hadith at ${ref}: textAr is empty and the render drew nothing`,
    };
  }
  const libraryWords = words(libraryText);
  if (cardWords.join(" ") === libraryWords.join(" ")) {
    return {
      state: "match",
      detail: `the card draws the whole report (${libraryWords.length} words) at ${ref}, graded ${gradeAr}`,
    };
  }
  const at = findWordRun(libraryWords, cardWords, 0);
  if (at >= 0) {
    const endsAtLibraryEnd = at + cardWords.length === libraryWords.length;
    return {
      state: "match",
      detail: `the card draws words ${at + 1}-${at + cardWords.length} of ${libraryWords.length} of the report at ${ref}${endsAtLibraryEnd && at > 0 ? " (the matn, the chain stripped)" : ""}, graded ${gradeAr}`,
    };
  }
  const firstDifference = cardWords.findIndex(
    (word, index) => word !== libraryWords[index]
  );
  const where = firstDifference < 0 ? cardWords.length : firstDifference + 1;
  return {
    state: "mismatch",
    detail: `the card's text is not the report at ${ref}: word ${where} is «${cardWords[firstDifference] ?? "-"}» on the card against «${libraryWords[firstDifference] ?? "-"}» in the library`,
  };
}

export type HadithLookupRow = {
  text_ar?: unknown;
  ref?: unknown;
  grade_ar?: unknown;
};

export type MeasureVerseCheckInput = {
  content: Record<string, unknown>;
  corpus: MushafCorpus;
  /** The string the render handed the card, when the caller holds it. */
  cardText?: string;
  /** Reads the hadith row the film names. Without it, a hadith film is not measured. */
  loadHadith?: (id: string) => Promise<HadithLookupRow | null>;
};

function objectField(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function positiveInteger(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

/** `quran:107:1` or `quran:107:1-7`, the two source-id shapes a Quran film carries. */
function windowFromSourceId(value: unknown): {
  surahId: number | null;
  fromAyah: number | null;
  toAyah: number | null;
} {
  const match =
    typeof value === "string"
      ? /^quran:(\d{1,3}):(\d{1,3})(?:-(\d{1,3}))?$/.exec(value.trim())
      : null;
  if (!match) return { surahId: null, fromAyah: null, toAyah: null };
  return {
    surahId: Number(match[1]),
    fromAyah: Number(match[2]),
    toAyah: match[3] ? Number(match[3]) : Number(match[2]),
  };
}

/**
 * The string the card drew, in the order of trust: what the render recorded,
 * then the field the card draws from. Never the narration - an empty `textAr`
 * with a full `text` is the adhkar defect, and reading the narration would pass
 * it.
 */
function cardBodyFor(
  content: Record<string, unknown>,
  explicit: string | undefined
): string {
  if (typeof explicit === "string") return explicit;
  const render = objectField(content.render);
  if (typeof render.cardText === "string") return render.cardText;
  if (typeof content.textAr === "string") return content.textAr;
  return "";
}

/**
 * The measurement that goes into `content.autoApprovalVerseCheck`.
 *
 * A film of a category that claims no scripture - a dua, a reminder, a story, a
 * kids episode - has no verse to match, so the gate measures what it can: that
 * the row carries the body the film will draw. Anything that claims Quran or
 * hadith is measured against the repository's mushaf or the library row.
 */
/**
 * The window a Quran row declares, read the three ways a row states it: `surahId` with
 * `fromAyah`/`toAyah`, a `quranWindow` object, or the `quran:107:1-7` source id. Null when
 * the row names no surah at all, which the card check refuses as `not_measured`.
 */
export function quranWindowOf(content: Record<string, unknown>): {
  surahId: number | null;
  fromAyah: number | null;
  toAyah: number | null;
} {
  const window = objectField(content.quranWindow);
  const fromSourceId = windowFromSourceId(content.sourceId);
  return {
    surahId:
      positiveInteger(content.surahId) ??
      fromSourceId.surahId ??
      positiveInteger(window.surahId),
    fromAyah:
      positiveInteger(window.fromAyah) ??
      positiveInteger(content.fromAyah) ??
      fromSourceId.fromAyah,
    toAyah:
      positiveInteger(window.toAyah) ??
      positiveInteger(content.toAyah) ??
      fromSourceId.toAyah,
  };
}

/**
 * The text the card SHOULD draw for the window a Quran row declares, taken from the
 * repository's mushaf. This is what the proof's negative control starts from: the right
 * text, then one letter of it changed. It returns null for a row that is not a Quran film
 * or that names no window, so a caller can tell "nothing to control" from "control passed".
 */
export function quranCardTextFromMushaf(
  content: Record<string, unknown>,
  corpus: MushafCorpus
): string | null {
  const type = String(content.type ?? content.sourceType ?? "").trim();
  if (type !== "quran") return null;
  const window = quranWindowOf(content ?? {});
  if (!window.surahId) return null;
  const ayahCount = corpus.ayahCount(window.surahId);
  if (!ayahCount) return null;
  const from = window.fromAyah ?? 1;
  const to = window.toAyah ?? ayahCount;
  const parts: string[] = [];
  for (let ayahNumber = from; ayahNumber <= to; ayahNumber += 1) {
    const raw = corpus.ayah(window.surahId, ayahNumber);
    if (raw === null) return null;
    parts.push(displayedAyahText(window.surahId, ayahNumber, raw));
  }
  return parts.length ? parts.join(" ") : null;
}

export async function measureVerseCheck(
  input: MeasureVerseCheckInput
): Promise<VerseGateCheck> {
  const content = input.content ?? {};
  const type = String(content.type ?? content.sourceType ?? "").trim();
  const cardText = cardBodyFor(content, input.cardText);

  if (type === "quran") {
    const window = quranWindowOf(content);
    const quranAyahs = Array.isArray(content.quranAyahs)
      ? (content.quranAyahs as Array<Record<string, unknown>>).map(ayah => ({
          ayahNumber: Number(ayah?.ayahNumber) || 0,
          text: typeof ayah?.text === "string" ? ayah.text : "",
        }))
      : [];
    return checkQuranCard({
      surahId: window.surahId ?? Number.NaN,
      fromAyah: window.fromAyah,
      toAyah: window.toAyah,
      cardText,
      quranAyahs,
      corpus: input.corpus,
    });
  }

  if (type === "hadith") {
    const sourceId =
      typeof content.sourceId === "string" ? content.sourceId.trim() : "";
    if (!sourceId) {
      return {
        state: "not_measured",
        detail:
          "the hadith film names no library row to compare its card against",
      };
    }
    if (!input.loadHadith) {
      return {
        state: "not_measured",
        detail: `no reader was supplied for the hadith library row ${sourceId}`,
      };
    }
    let row: HadithLookupRow | null = null;
    try {
      row = await input.loadHadith(sourceId);
    } catch (error) {
      return {
        state: "not_measured",
        detail: `the hadith library row ${sourceId} could not be read: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
    if (!row) {
      return {
        state: "not_measured",
        detail: `the hadith library row ${sourceId} does not exist`,
      };
    }
    return checkHadithCard({
      cardText,
      libraryText: typeof row.text_ar === "string" ? row.text_ar : "",
      ref: typeof row.ref === "string" ? row.ref : "",
      gradeAr: typeof row.grade_ar === "string" ? row.grade_ar : "",
    });
  }

  // A category that claims no scripture draws something other than `textAr` on its card - an adhkar
  // card draws the count and the reference, a dua card draws the dua - so the card's text is not
  // evidence about the row's body here. What is evidence is whether the row carries a body at all: the
  // adhkar row behind JuOV5ssu4KA had `textAr`, `text` and `prompt` empty, and the film narrated its
  // own description for ten seconds. That is a body this refuses, and it is not a comparison against
  // the request's text, only a refusal to call an empty row measured.
  const bodyFields = ["textAr", "text", "script", "prompt", "narration"];
  const carried = bodyFields.find(field => {
    const value = content[field];
    return typeof value === "string" && value.trim().length > 0;
  });
  if (!carried) {
    return {
      state: "not_measured",
      detail: `the row carries no body (type ${type || "unknown"}): textAr, text, script and prompt are all empty, so the film has nothing to draw or narrate`,
    };
  }
  return {
    state: "match",
    detail: `no verse or hadith is claimed (type ${type || "unknown"}); the row carries its body in ${carried}, ${words(String(content[carried])).length} words`,
  };
}

/**
 * The ayahs a row's own card body holds, read out of the mushaf when the row carries no list.
 *
 * `resolveQuranFilmBody` refuses a quran row with no `quranAyahs`, and that refusal is right about what
 * a film needs and wrong about who has it. Every quran row seeded before 2026-12-18 was written without
 * the array, so on 2026-12-21 row 2fec6ed1 - a film of al-Baqarah 2:13 - was refused with "لا آيات
 * لسورة رقم 2 في المستودع", which was false: the repository holds all 6236 ayahs, the row held the verse
 * in `textAr`, and the array was the only thing missing. A message that blames the corpus sends the next
 * person to the wrong file.
 *
 * So the body is read back into ayahs, and the reading is exact or it is a refusal:
 *
 *  - every ayah is compared to the row's body word for word with the marks preserved
 *    (`comparableSourceTextPreservingMarks`), in order, and must begin where the previous one ended;
 *  - a body that is one letter off is refused and the difference is named - the ayah, the position and
 *    both words - because "close enough" is how a paraphrase becomes a verse;
 *  - a body that carries words past the last matched ayah is refused, so a span cannot be declared
 *    narrow and then draw more than it declares;
 *  - nothing here decides the ayah window on its own: the row's declared span is the window, and the
 *    chapter's full range is the window only when the row declares none.
 */
export type DerivedQuranAyahs =
  | { ok: true; ayahs: { ayahNumber: number; text: string }[]; matched: number[] }
  | { ok: false; reasonAr: string };

export function deriveQuranAyahsFromBody(input: {
  surahId: number;
  fromAyah?: unknown;
  toAyah?: unknown;
  bodyText: string;
  corpus: MushafCorpus;
}): DerivedQuranAyahs {
  const { corpus } = input;
  const surahId = Number(input.surahId);
  if (!Number.isInteger(surahId) || surahId < 1 || surahId > 114) {
    return { ok: false, reasonAr: `الصف لا يسمّي سورة صحيحة (surahId ${String(input.surahId)})، فلا يمكن اشتقاق آياته من المصحف.` };
  }
  const name = getSurahName(surahId) || `السورة ${surahId}`;
  const ayahCount = corpus.ayahCount(surahId);
  if (!ayahCount) {
    return { ok: false, reasonAr: `سورة ${name} (${surahId}) ليست في مصحف المستودع، فلا يمكن اشتقاق آياتها منه.` };
  }
  const requestedFrom = Number(input.fromAyah);
  const requestedTo = Number(input.toAyah);
  const fromAyah = Number.isInteger(requestedFrom) && requestedFrom > 0 ? requestedFrom : 1;
  const toAyah = Number.isInteger(requestedTo) && requestedTo > 0 ? requestedTo : ayahCount;
  if (fromAyah > toAyah || toAyah > ayahCount) {
    return {
      ok: false,
      reasonAr: `نافذة الآيات ${fromAyah}-${toAyah} خارج سورة ${name} (${surahId})، التي فيها ${ayahCount} آية.`,
    };
  }
  const bodyWords = exactWords(input.bodyText);
  if (!bodyWords.length) {
    return {
      ok: false,
      reasonAr: `الصف لا يحمل نصًّا لسورة ${name} (${surahId}:${fromAyah}-${toAyah})، فلا شيء يُشتق منه.`,
    };
  }

  const ayahs: { ayahNumber: number; text: string }[] = [];
  let cursor = 0;
  for (let ayahNumber = fromAyah; ayahNumber <= toAyah && cursor < bodyWords.length; ayahNumber += 1) {
    const raw = corpus.ayah(surahId, ayahNumber);
    if (raw === null) continue;
    const displayed = displayedAyahText(surahId, ayahNumber, raw);
    const target = exactWords(displayed);
    if (!target.length) continue;
    if (findWordRun(bodyWords, target, cursor) === cursor) {
      ayahs.push({ ayahNumber, text: displayed });
      cursor += target.length;
    }
  }

  if (!ayahs.length) {
    // Name the difference rather than the distance: the ayah that shares the longest opening, the
    // position where it stops agreeing, and both words. "Does not match" alone sends a reader back to
    // the corpus; the words send them to the line that is wrong.
    let best: { ayahNumber: number; agreed: number; got: string; want: string } | null = null;
    for (let ayahNumber = fromAyah; ayahNumber <= toAyah; ayahNumber += 1) {
      const raw = corpus.ayah(surahId, ayahNumber);
      if (raw === null) continue;
      const target = exactWords(displayedAyahText(surahId, ayahNumber, raw));
      let agreed = 0;
      while (agreed < target.length && agreed < bodyWords.length && target[agreed] === bodyWords[agreed]) agreed += 1;
      if (agreed > 0 && (!best || agreed > best.agreed)) {
        best = {
          ayahNumber,
          agreed,
          got: bodyWords[agreed] ?? "(nothing - the body ends here)",
          want: target[agreed] ?? "(nothing - the ayah ends here)",
        };
      }
    }
    if (best) {
      return {
        ok: false,
        reasonAr:
          `الصف لا يطابق آية في سورة ${name} (${surahId}:${fromAyah}-${toAyah}): أول اختلاف عند الكلمة ` +
          `${best.agreed + 1} من الآية ${best.ayahNumber}، في الصف «${snippet(best.got, 40)}» ` +
          `وفي المصحف «${snippet(best.want, 40)}». لا تُقبل المطابقة التقريبية.`,
      };
    }
    return {
      ok: false,
      reasonAr:
        `الصف لا يطابق آية في سورة ${name} (${surahId}:${fromAyah}-${toAyah}): لا كلمة مشتركة مع أي آية في ` +
        `النافذة، وأول ما فيه «${snippet(bodyWords.slice(0, 6).join(" "), 60)}».`,
    };
  }

  if (cursor < bodyWords.length) {
    return {
      ok: false,
      reasonAr:
        `الصف يحمل ${bodyWords.length - cursor} كلمة بعد الآية ${ayahs[ayahs.length - 1].ayahNumber} لا تقع في ` +
        `النافذة ${fromAyah}-${toAyah} من سورة ${name} (${surahId})، فلا تُشتق آياته من نافذة أضيق مما يحمل.`,
    };
  }

  return { ok: true, ayahs, matched: ayahs.map(ayah => ayah.ayahNumber) };
}
