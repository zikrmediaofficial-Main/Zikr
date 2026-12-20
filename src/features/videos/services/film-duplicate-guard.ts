import { filmContentHash } from '../providers/film-content-hash';
import { resolveFilmDurationSeconds, resolveFilmIdentity, describeFilmDuration, type FilmIdentity } from './film-identity';

/**
 * One film, one row.
 *
 * The unique index on content_hash cannot do this: content_hash includes templateVersion,
 * language and style, and the template is bound per automation key, so the same words under a
 * different key produce a different content_hash and a second row for one film. Thirteen of those
 * went out on the channel before this existed.
 *
 * The refusal names the film it collides with - request id, title, duration - because "duplicate"
 * on its own tells the caller nothing they can act on.
 */

export type FilmDuplicate = {
  id: string;
  title: string;
  durationSeconds: number | null;
  status: string;
};

/**
 * A status that means the film did not happen, so the same film may be queued again. Everything
 * else - including a status this code has never heard of - counts as a live film and refuses,
 * because a guard that fails open is a guard that does not fire.
 */
const RETRYABLE_STATUSES = new Set(['failed', 'cancelled', 'canceled', 'error', 'rejected']);

export function isRetryableStatus(status: string | null | undefined): boolean {
  return RETRYABLE_STATUSES.has(String(status ?? '').trim().toLowerCase());
}

export class DuplicateFilmError extends Error {
  readonly existing: FilmDuplicate;
  readonly filmHash: string;

  constructor(existing: FilmDuplicate, filmHash: string) {
    super(
      `This film already exists as request ${existing.id} "${existing.title}" (${describeFilmDuration(existing.durationSeconds)}, status ${existing.status}). `
      + 'Nothing new was queued: the same film is not published twice. If the existing film failed, retry that request instead.',
    );
    this.name = 'DuplicateFilmError';
    this.existing = existing;
    this.filmHash = filmHash;
  }
}

type RequestFn = <T>(path: string, init?: RequestInit) => Promise<T | null>;

type CandidateRow = {
  id: string;
  title: string | null;
  status: string | null;
  category: string | null;
  content: Record<string, unknown> | null;
  render_duration_ms: number | null;
};

const SELECT = 'id,title,status,category,content,render_duration_ms';

function toDuplicate(row: CandidateRow): FilmDuplicate {
  return {
    id: row.id,
    title: row.title ?? '',
    durationSeconds: resolveFilmDurationSeconds({ content: row.content, renderDurationMs: row.render_duration_ms }),
    status: row.status ?? '',
  };
}

/**
 * The first live film that is this same film, or null.
 *
 * Two reads, because the column is new: rows written before the backfill carry no film_hash, and
 * a guard that only looked at film_hash would not fire on any of them - which is the state the
 * channel is in today. The second read is bounded to one category and only matches rows that
 * still have no hash, so it empties itself as the backfill runs.
 */
export async function findDuplicateFilm(
  request: RequestFn,
  filmHash: string,
  identity: FilmIdentity,
): Promise<FilmDuplicate | null> {
  const byHash = await request<CandidateRow[]>(
    `/rest/v1/video_generation_requests?film_hash=eq.${encodeURIComponent(filmHash)}&select=${SELECT}&limit=25`,
  );
  for (const row of byHash ?? []) {
    if (!isRetryableStatus(row.status)) return toDuplicate(row);
  }

  const unhashed = await request<CandidateRow[]>(
    `/rest/v1/video_generation_requests?film_hash=is.null&category=eq.${encodeURIComponent(identity.category)}&select=${SELECT}&order=created_at.desc&limit=200`,
  );
  for (const row of unhashed ?? []) {
    if (isRetryableStatus(row.status)) continue;
    const other = resolveFilmIdentity({
      category: row.category ?? '',
      content: row.content ?? {},
      description: null,
    });
    if (filmContentHash(other) === filmHash) return toDuplicate(row);
  }

  return null;
}

/** Throws DuplicateFilmError when this film is already live. */
export async function assertNoDuplicateFilm(
  request: RequestFn,
  filmHash: string,
  identity: FilmIdentity,
): Promise<void> {
  const existing = await findDuplicateFilm(request, filmHash, identity);
  if (existing) throw new DuplicateFilmError(existing, filmHash);
}
