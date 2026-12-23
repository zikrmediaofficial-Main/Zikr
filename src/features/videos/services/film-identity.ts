/**
 * What a film is, read off a request row or a writer's payload.
 *
 * Extracted from createVideoGenerationRequest so the duplicate guard and the backfill read the
 * words from the same place the writer does. The words of a row are not always in `script`: the
 * writer takes the first non-empty of textAr, text, script, prompt, narration, and only then the
 * description. A guard or a backfill that guessed `script` would hash a different film than the
 * one that was written - which is exactly the defect this whole change exists to remove.
 */

export type FilmIdentity = {
  category: string;
  sourceId: string;
  text: string;
  format: string;
};

const TEXT_KEYS = ['textAr', 'text', 'script', 'prompt', 'narration'] as const;

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** The source id that says a film's identity is the sha256 of its own bytes. */
export const FILM_SHA256_SOURCE_ID = 'film-sha256';

function resolveFormat(content: Record<string, unknown>): string {
  const resolution = asString(content.resolution);
  if (/^\d+x\d+$/.test(resolution)) {
    return Number(resolution.split('x')[0]) > Number(resolution.split('x')[1]) ? 'horizontal' : 'vertical';
  }
  return content.videoFormat === 'horizontal' ? 'horizontal' : 'vertical';
}

export function resolveFilmIdentity(input: {
  category: string;
  content: Record<string, unknown>;
  description?: string | null;
}): FilmIdentity {
  const content = input.content ?? {};
  const category = asString(input.category).trim();

  const text = TEXT_KEYS
    .map((key) => content[key])
    .find((value): value is string => typeof value === 'string' && Boolean(value.trim()))?.trim()
    ?? asString(input.description).trim();

  // A film whose provenance is its own bytes. A handmade film placed through the manual-episode
  // route was not produced from words by a template, so hashing its description would claim a
  // render that never happened. What the placement did record, at the moment a person approved it,
  // is the sha256 of the file; that is the identity, and it is what the approval fingerprint has to
  // move with. `sourceId` says which kind of identity this is, so nothing downstream has to guess.
  const filmSha256 = asString(content.filmSha256).trim().toLowerCase();
  if (/^[0-9a-f]{64}$/.test(filmSha256)) {
    return {
      category,
      sourceId: FILM_SHA256_SOURCE_ID,
      text: filmSha256,
      format: resolveFormat(content),
    };
  }

  const sourceId = typeof content.sourceId === 'string'
    ? content.sourceId
    : typeof content.curatedSourceId === 'string'
      ? content.curatedSourceId
      : '';

  return { category, sourceId, text, format: resolveFormat(content) };
}

/**
 * The duration of a film, in seconds, from whichever field the row carries it in, or null when
 * the row does not record one. A refusal that says "duration unknown" is honest; a refusal that
 * invents 0 is not.
 */
export function resolveFilmDurationSeconds(input: {
  content?: Record<string, unknown> | null;
  renderDurationMs?: number | null;
}): number | null {
  const content = input.content ?? {};
  for (const key of ['durationSeconds', 'durationSec', 'duration_s', 'duration']) {
    const value = content[key];
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) return Math.round(value);
    if (typeof value === 'string' && /^\d+(\.\d+)?$/.test(value.trim())) {
      const parsed = Number(value.trim());
      if (parsed > 0) return Math.round(parsed);
    }
  }
  const ms = input.renderDurationMs;
  if (typeof ms === 'number' && Number.isFinite(ms) && ms > 0) return Math.round(ms / 1000);
  return null;
}

export function describeFilmDuration(seconds: number | null): string {
  if (seconds === null) return 'duration unknown';
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return minutes > 0 ? `${minutes}m ${rest}s` : `${rest}s`;
}
