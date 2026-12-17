import {
  quranAyahFilmRefusal,
  quranManualDuplicateRefusal,
  type QuranAyahFilmRefusalCode,
} from "./quran-manual-film-policy";
import { QURAN_AYAH_TIMINGS } from "./quran-ayah-windows";
import { resolveQuranFilmSource, type QuranFilmSourceResult, type VideoSource } from "./video-sources";

/**
 * The one gate the manual quran path has: may this ayah be filmed, and if not, why.
 *
 * It exists because the path used to have two gates that never met. The lookup answered a verse it could
 * not resolve with `null` for several different reasons and turned all of them into «لم نعثر على هذه
 * الآية في المصحف المخزن»; the create path had a second rule that allowed a film for every surah outside
 * the bundled set and refused ayah 1 of a bundled one, while the lookup could only resolve a surah inside
 * that set. Measured on 2026-12-17: all 86 verses the composer offered existed, none of them could be
 * filmed, and the page blamed the verse.
 *
 * A `null` cannot carry a reason and two rules written apart cannot stay in step, so this module answers
 * with a verdict: either the source to film, or a code, the sentence a person should read, and the status
 * to return. Both doors of the manual path call this function and neither keeps a rule of its own -
 * /api/admin/video-generation/sources (the lookup) and /api/admin/videos/create (the create path). That is
 * the shape assertNotEditorialAdhkarSource already has on the adhkar path, and it holds there because both
 * sides call the same code.
 *
 * The reasons themselves are one table in quran-manual-film-policy.ts, and the resolution is one function
 * in video-sources.ts. This module is only the door contract: which reason applies to a manual request,
 * and what status it answers with.
 */

export type QuranAyahFilmVerdict =
  | { filmable: true; source: VideoSource }
  | {
      filmable: false;
      code: QuranAyahFilmRefusalCode;
      /** The sentence the page shows. It says what is actually wrong, and never blames the verse. */
      reasonAr: string;
      /** The status both doors answer with, so the lookup and the create path cannot disagree. */
      httpStatus: 400 | 404 | 409;
    };

/**
 * The verdict both doors call.
 *
 * A caller must not re-implement any part of the answer. If a new reason to refuse appears it is added to
 * the table and to this function, and both doors get it in the same deploy.
 */
export async function quranAyahFilmVerdict(
  input: { surahId: number; ayahNumber: number },
  /**
   * The resolver, injectable so the door contract can be tested without a database. Production passes
   * nothing and gets the real one; a caller must never pass a different resolver to change the answer.
   */
  deps: {
    resolve?: (surahId: number, ayahNumber: number) => Promise<QuranFilmSourceResult>;
  } = {},
): Promise<QuranAyahFilmVerdict> {
  const resolve = deps.resolve ?? resolveQuranFilmSource;
  const resolved = await resolve(input.surahId, input.ayahNumber);
  if (!resolved.ok) return { filmable: false, ...quranAyahFilmRefusal(resolved.code) };

  // The verse can be cut out of the recording. The last manual-only question is whether the film it makes
  // is the one the worker already makes - a window covering the whole chapter of a surah in the worker's
  // catalogue. A single verse inside a chapter is a different film and passes.
  const window = resolved.source.window;
  if (window) {
    // The timings must cover a chapter from ayah 1 without a gap (quran-ayah-windows refuses anything
    // else), so their length is the chapter's ayah count.
    const ayahCount = QURAN_AYAH_TIMINGS.get(input.surahId)?.length ?? 0;
    const duplicate = quranManualDuplicateRefusal({
      surahId: input.surahId,
      fromAyah: window.fromAyah,
      toAyah: window.toAyah,
      ayahCount,
    });
    if (duplicate) return { filmable: false, ...quranAyahFilmRefusal(duplicate) };
  }

  return { filmable: true, source: resolved.source };
}
