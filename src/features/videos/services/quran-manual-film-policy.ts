import { bundledQuranAudioUrl } from "./bundled-quran-audio";
import { QURAN_AYAH_TIMINGS } from "./quran-ayah-windows";

/**
 * What the manual quran path may film.
 *
 * It used to film a whole chapter for every pick, because the resolver collapsed every ayah to `quran:X:1`.
 * Measured on 2026-12-17: thirty-six completed quran films, thirty of them on ayah 1, and the only ayah
 * carrying two films was al-Fatiha 1:1. Each was valid on its own, which is why no gate caught them.
 *
 * Now that fourteen chapters carry measured ayah boundaries, a verse inside one of them is a real film: the
 * resolver reports `quran:X:N`, the card names that verse, and the render cuts the recording to the measured
 * start and end of it. What this rule refuses is the verse we cannot cut - a chapter with no recitation, and
 * a chapter whose boundaries were never measured. Those are different sentences because the fix differs: one
 * needs a recording, the other needs a measurement.
 *
 * No bypass. A bypass is the path of least resistance the first time somebody is in a hurry, and a guard
 * with a bypass is decoration.
 */

/**
 * The sentence for a pick whose chapter has a recording but no measured boundaries.
 *
 * The API returns this same text as its refusal, so the operator cannot read one thing in the studio and
 * another from the server.
 */
export const MANUAL_QURAN_PATH_UNAVAILABLE_AR =
  "هذه الآية لا يمكن تصويرها الآن: تلاوة سورتها محفوظة، لكن حدود آياتها غير مقيسة، " +
  "والمسار لا يقطع آية بحدس. اختر آية من سورة قِيست حدود آياتها.";

/**
 * Why this manual quran film cannot be made, or null when it can.
 *
 * The manual path used to refuse every pick of a bundled surah, because the only thing it could produce was
 * the whole chapter under a narrower card. That was true while the resolver collapsed every ayah to
 * `quran:X:1`. It is no longer the whole truth: fourteen chapters now carry measured ayah boundaries, and a
 * verse inside one of them can be cut out of the recording at the boundary the measurement put there.
 *
 * So the rule is now about the recording rather than about the category. A verse is refused when the chapter
 * has no bundled recitation at all, and when it has one whose ayah boundaries were never measured - because
 * the only way to film it then would be to estimate a boundary, and an estimated boundary on a Quran verse is
 * the one error worth refusing outright. What is left open is a verse we can cut at a measured edge.
 */
export function manualQuranFilmRefusal(input: { surahId: number; ayahNumber: number }): string | null {
  if (!Number.isInteger(input.surahId) || input.surahId < 1 || input.surahId > 114) return null;
  // A number that is not an ayah is the validation's business, not this rule's.
  if (!Number.isInteger(input.ayahNumber) || input.ayahNumber < 1) return null;
  // The recording is checked first, because a measured window without a file is not filmable and the sentence
  // for it is about the recording, not about the measurement.
  if (!bundledQuranAudioUrl(input.surahId)) {
    return (
      "هذه السورة بلا تلاوة محفوظة بعد، فلا يمكن تصوير آية منها الآن. " +
      "التلاوة المرخّصة تغطي السور القصيرة فقط حتى تُضاف غيرها."
    );
  }
  const timings = QURAN_AYAH_TIMINGS.get(input.surahId);
  if (timings?.some((entry) => entry.ayahNumber === input.ayahNumber)) return null;
  return MANUAL_QURAN_PATH_UNAVAILABLE_AR;
}

/**
 * What the studio says beside a quran pick that cannot become a film, or null when it can.
 *
 * One sentence, the same one the API returns, so the operator reads the refusal while choosing rather than
 * after writing a title.
 */
export function manualQuranFilmNotice(input: { surahId: number; ayahNumber: number }): string | null {
  return manualQuranFilmRefusal(input);
}
