import { filmContentHash } from '../providers/film-content-hash';
import { isRetryableStatus } from './film-duplicate-guard';
import { resolveFilmIdentity } from './film-identity';

/**
 * One film, one row, decided where the request is seeded.
 *
 * Every automation key in the seeder carries the run it belongs to: `adhkar-evening:18`,
 * `quran-khatmah:18:36`, `friday-hadith:2026-12-18`. The unique index on automation_key therefore
 * dedupes a run, and nothing dedupes the film: the same dhikr handed out again by the pool rotation
 * on another day, or by the morning branch after the evening one, arrives under a key nothing has
 * seen and mints a fresh content id.
 *
 * Measured against the production table on 2026-12-22: 23 film hashes were carried by 48 requests,
 * and 40 titles by more than one content id. The studio writer has refused a duplicate film since
 * #1425; the factory's own insert had no such check, so the duplicates came from the seeder.
 *
 * The identity used here is the film - category, source, words and format - read by the same
 * reader the studio guard uses. A film that already exists is not seeded again. A failed film may
 * be, because a failure is not a film.
 */

export type SeedFilmRow = {
  id: string;
  title?: string | null;
  status?: string | null;
  automation_key?: string | null;
};

export type FilmSeedCollision = {
  /** "same-key": this automation key already has a row. "same-film": another key has this film. */
  kind: 'same-key' | 'same-film';
  row: SeedFilmRow;
};

/**
 * A status that means the film did not happen, so the same film may be seeded again. Everything
 * else - including a status this code has never heard of - counts as a live film and refuses,
 * because a guard that fails open is a guard that does not fire.
 */
export function isLiveFilmStatus(status: string | null | undefined): boolean {
  return !isRetryableStatus(status);
}

/**
 * The live film this seed would duplicate, or null.
 *
 * `same-key` is the idempotent case the seeder already handles: the run that asks twice for one
 * slot. `same-film` is the one this guard exists for: a different key, the same film.
 */
export function filmSeedCollision(
  rows: readonly SeedFilmRow[] | null | undefined,
  input: { automationKey: string },
): FilmSeedCollision | null {
  const live = (rows ?? []).filter((row) => isLiveFilmStatus(row.status));
  if (!live.length) return null;
  const key = (input.automationKey ?? '').trim();
  const sameKey = key ? live.find((row) => (row.automation_key ?? '').trim() === key) : undefined;
  if (sameKey) return { kind: 'same-key', row: sameKey };
  return { kind: 'same-film', row: live[0] };
}

/**
 * The reason recorded for the slot, in the same voice as the seeder's other refusals: it names the
 * request that already holds the film, so whoever reads the control centre can open it rather than
 * guess which film was meant.
 */
/**
 * The sentence a slot carries when its automation key already has a request today.
 *
 * This is the seeder asking twice, not a shortage, and it is written from eight places - the collision
 * guard and seven branch loops. It lives here so the eight agree by construction: the same sentence in
 * eight files is the same sentence until someone edits one of them.
 */
export function sameKeySkipReason(automationKey: string): string {
  return `الفتحة لم تُنتج طلبًا لأن المفتاح ${automationKey} له طلب بالفعل في يوم القاهرة هذا؛ لا يُنشأ طلب ثانٍ لنفس الفتحة.`;
}

export function filmSeedCollisionReason(
  collision: FilmSeedCollision,
  input: { automationKey: string; filmHash: string },
): string {
  const existing = collision.row;
  if (collision.kind === 'same-key') {
    return sameKeySkipReason(input.automationKey);
  }
  const where = existing.automation_key
    ? ` بالمفتاح ${existing.automation_key}`
    : ' وبلا مفتاح تشغيل';
  return `الفيلم موجود بالفعل (الطلب ${existing.id}${where}) بنفس الكلمات والمصدر، فلم يُنشأ له معرّف محتوى ثانٍ؛ الفتحة تُترك لذكر آخر بدل نشر الفيلم نفسه مرتين.`;
}

/** The run-log line, so a log says which film the seeder recognised instead of only that it skipped. */
export function describeFilmSeedCollision(collision: FilmSeedCollision, filmHash: string): string {
  const key = collision.row.automation_key ? ` (key ${collision.row.automation_key})` : ' (no automation key)';
  return collision.kind === 'same-key'
    ? `film ${filmHash.slice(0, 12)} is already seeded under this key as request ${collision.row.id}${key}`
    : `film ${filmHash.slice(0, 12)} already exists as request ${collision.row.id}${key}; refusing a second content id for it`;
}

/**
 * The rows the hash cannot see.
 *
 * The factory began writing film_hash on 2026-12-20 (#1446) and only began refusing a duplicate film
 * on 2026-12-22 (#1825). Every request seeded before either date carries no hash, so a guard that reads
 * `film_hash=eq.<hash>` and nothing else cannot see the film it is about to make a second time. The
 * studio guard has read those rows and recomputed their identity since #1425
 * (src/features/videos/services/film-duplicate-guard.ts); the factory's did not, which is how the
 * duplicate pairs already on the hub survived the guard landing.
 *
 * The recomputation uses the same reader the writer used, so a row that says its words in `script`
 * rather than `textAr` is read the same way here as it was when it was written.
 */
export type UnhashedFilmRow = SeedFilmRow & {
  content?: Record<string, unknown> | null;
  category?: string | null;
};

export function rowsHoldingFilm(
  rows: readonly UnhashedFilmRow[] | null | undefined,
  filmHash: string,
): SeedFilmRow[] {
  const held: SeedFilmRow[] = [];
  for (const row of rows ?? []) {
    const identity = resolveFilmIdentity({
      category: String(row.category ?? ''),
      content: row.content ?? {},
      description: null,
    });
    if (filmContentHash(identity) === filmHash) held.push(row);
  }
  return held;
}

/**
 * The automation key of a Quran film, taken from the film.
 *
 * The day's two Quran slots take adjacent ordinals (`day*2 + slot`), which is what stopped one row in
 * a Cairo day from giving both slots the same ordinal. But an ordinal is not a film. Every span the
 * window switch can plan today falls under the recitation floor and is filmed as the whole chapter, so
 * two ordinals inside one short surah resolve to the same film, and the keys that carried those
 * ordinals were supposed to differ: quran-khatmah:18:36 and quran-khatmah:18:37 are the two Al-Ikhlas
 * films on the hub. The unique index on automation_key was doing exactly what it was told; the identity
 * it was told about was the slot, not the film.
 *
 * A key taken from the film cannot tell two requests for one film apart, so the second request finds
 * the key already held and the slot is left for another surah.
 */
export function quranFilmAutomationKey(filmHash: string): string {
  return `quran-khatmah:film:${filmHash.slice(0, 16)}`;
}

/** The reason recorded for a Quran slot whose film another request already holds. */
export function quranFilmKeySkipReason(existing: SeedFilmRow): string {
  const where = existing.automation_key ? ` بالمفتاح ${existing.automation_key}` : '';
  return `الفيلم موجود بالفعل (الطلب ${existing.id}${where}) بنفس السورة والنص: المفتاح مأخوذ من الفيلم لا من الفتحة التي طلبته، فالفتحة التي تطلب فيلمًا موجودًا لا تُنشئ معرّف محتوى ثانيًا وتُترك لسورة أخرى بدل نشر الفيلم نفسه مرتين.`;
}
