import { BUNDLED_QURAN_SURAH_IDS } from "./bundled-quran-audio";

/**
 * What the manual quran path may film, now that the worker films the same twelve surahs itself.
 *
 * The manual path does not film an ayah. The only recitation the quran category may use is a set of
 * chapter recordings, and no ayah timings exist for them: silencedetect finds no gap at any threshold, so a
 * verse cannot be cut out of one. quranSource() therefore answers every quran pick, ayah 3 of al-Fatiha
 * included, with the whole surah: the id quran:X:1, the card "سورة X، الآيات ١-N", and the full recording.
 * The ayah the operator chose survives only as the label the studio prints beside the form.
 *
 * So the duplicate is not "ayah 1", it is "the surah". Any pick of a surah the worker owns produces the film
 * the worker already made. Measured on 2026-12-17: thirty-six completed quran films, thirty of them on
 * ayah 1, and the only ayah carrying two films was al-Fatiha 1:1. Each was valid on its own, which is why no
 * gate was ever going to catch them.
 *
 * The rule refuses ayah 1 of a bundled surah. Because the resolver collapses every ayah to that same id,
 * that refuses every manual request on the twelve in practice; the words below say so, because an operator
 * who asked for ayah 5 should not be told about ayah 1. The other hundred and two surahs are open to this
 * rule. Today the resolver cannot serve them either, since a surah with no bundled recording has no audio to
 * film, and that gap belongs to the plan rather than to this guard.
 *
 * No bypass. A bypass is the path of least resistance the first time somebody is in a hurry, and a guard
 * with a bypass is decoration.
 */

function bundledSurah(surahId: number): boolean {
  return Number.isInteger(surahId) && BUNDLED_QURAN_SURAH_IDS.includes(surahId);
}

/** Why this manual quran film is refused, or null when it may be made. */
export function manualQuranFilmRefusal(input: { surahId: number; ayahNumber: number }): string | null {
  if (!bundledSurah(input.surahId)) return null;
  if (Number(input.ayahNumber) !== 1) return null;
  return (
    "هذا المسار يصوّر سورة كاملة لا آية: التلاوة المحفوظة سورة كاملة بلا توقيتات آيات، " +
    "فأي آية تختارها من هذه السورة تُنتج فيلم السورة كاملة، وهو الفيلم نفسه الذي يصوّره العامل. " +
    "اختر سورة أخرى، أو اترك هذه السورة للعامل."
  );
}

/**
 * Why the studio no longer offers the quran category in the manual path.
 *
 * The category card, the step that opens from a saved draft and the client-side refusal all read this one
 * sentence, so the three cannot drift. It gives the reason rather than saying the option is gone: a missing
 * button teaches nobody, and the next person rebuilds it.
 */
export const MANUAL_QURAN_PATH_UNAVAILABLE_AR =
  "المسار اليدوي لا يصوّر آية: التلاوة المرخّصة عندنا سور كاملة بلا توقيتات آيات، " +
  "فأي اختيار آية يُنتج فيلم السورة كاملة، وهو الفيلم نفسه الذي يصوّره العامل. " +
  "يعود الخيار عندما تتوفر تلاوة آية بآية برخصة موثّقة.";

export type QuranDraftStepState = {
  /** The sentence above the picker, or null when this is not a quran request. */
  notice: string | null;
  /** True when the studio keeps the quran step open, so a saved request can still be read. */
  pickerVisible: boolean;
  /** True when pressing send is refused, with `notice` as the reason. */
  submitRefused: boolean;
};

/**
 * What the quran step does with a request that already exists.
 *
 * The category is closed for new work, but rows saved before it closed still open in the studio, and those
 * rows are not all the same shape: one saved before 12 December can carry a per-ayah source id
 * (`quran:1:3`) and a verses.quran.com audio URL, and one saved after can carry `quran:1:1` with the bundled
 * scheme. The step must not care which: it opens, it says why the path is closed, and it refuses at send.
 *
 * The decision lives here rather than in the component so it can be tested with a pre-change draft, which is
 * the one case the panel measurement cannot reach - no account has a saved quran draft to open.
 */
export function quranDraftStepState(input: { category: string | null | undefined }): QuranDraftStepState {
  if (String(input.category ?? "").trim() !== "quran") {
    return { notice: null, pickerVisible: false, submitRefused: false };
  }
  return { notice: MANUAL_QURAN_PATH_UNAVAILABLE_AR, pickerVisible: true, submitRefused: true };
}

/**
 * What the studio says beside a quran draft saved before the path closed, or null when there is nothing to
 * say.
 *
 * One sentence for every ayah of a bundled surah, because the situation is the same for all of them: the
 * film that would come out is the whole surah, and the worker already made it.
 */
export function manualQuranFilmNotice(input: { surahId: number; ayahNumber: number }): string | null {
  if (!bundledSurah(input.surahId)) return null;
  return (
    "اختيار أي آية من هذه السورة يُنتج فيلم السورة كاملة، لأن التلاوة المحفوظة سورة كاملة بلا توقيتات آيات. " +
    "والعامل يصوّر هذه السورة بنفسه، فالطلب سيُرفض. اختر سورة لا يصوّرها العامل."
  );
}
