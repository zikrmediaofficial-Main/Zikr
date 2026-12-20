// Two films are the same film when their words and their length agree.
//
// The channel carried 13 genuine second uploads and 2 rows with no platform id at all on
// 2026-12-20, and nothing refused them: the factory has an automation_key for idempotency and it
// still produced two uploads of one film, because a key per run is not a key per film. This module
// is the content key - type, words and length - so a render or a publish can ask "is this film
// already here?" and get an answer that survives a re-render.
//
// Two numbers decide whether it is useful or harmful:
//   * the title normaliser, because a wrong one refuses a legitimately different film;
//   * the duration tolerance, because exact equality lets a duplicate through - two renders of one
//     film differ by milliseconds (27 ms measured on the Friday film).
// Both are tested against the real catalogue, not against invented cases.

/** Diacritics, tatweel, the dash variants and punctuation carry no meaning in a film title. */
export function normaliseFilmTitle(title: string | null | undefined): string {
  return (title ?? "")
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "") // Arabic diacritics and tatweel
    .replace(/[\u2010-\u2015\u2212]/g, " ") // dash variants, including the minus sign
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * The tolerance, stated once: two seconds. Two renders of the same film drift by milliseconds
 * (27 ms measured), and two genuinely different films differ by minutes, so two seconds catches
 * every re-render and refuses nothing real.
 */
export const FILM_DURATION_TOLERANCE_SECONDS = 2;

export function filmDurationBucket(durationSeconds: number | null | undefined): number {
  const seconds = Math.max(0, Math.round(Number(durationSeconds) || 0));
  return Math.round(seconds / FILM_DURATION_TOLERANCE_SECONDS) * FILM_DURATION_TOLERANCE_SECONDS;
}

export type FilmIdentity = { title: string | null | undefined; duration: number | null | undefined };

export function filmKey(film: FilmIdentity): string {
  return `${normaliseFilmTitle(film.title)}#${filmDurationBucket(film.duration)}`;
}

export type FilmDuplicateMatch<T> = { existing: T; existingKey: string };

/**
 * The first existing film that is the same film as the candidate, or null. The caller names it in
 * the refusal - "this would be a second upload of <title> (<duration>), existing video <id>" - so a
 * refusal says what to do rather than only what went wrong.
 */
export function findDuplicateFilm<T extends FilmIdentity>(
  candidate: FilmIdentity,
  existing: readonly T[],
): FilmDuplicateMatch<T> | null {
  const key = filmKey(candidate);
  if (!normaliseFilmTitle(candidate.title)) return null;
  const match = existing.find((film) => filmKey(film) === key);
  return match ? { existing: match, existingKey: key } : null;
}
