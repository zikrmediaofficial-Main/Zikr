import approvedSourcesFile from "../../../../scripts/clay-series/recitation/approved-sources.json";

/**
 * The recitation gate, on the publish side.
 *
 * `scripts/clay-series/recitation/gate.py` already refuses a render whose recitation has no
 * approved source, and `approved-sources.json` is empty on purpose. The episodes still shipped,
 * because the gate guards the builder and nothing guards the queue: the films were built outside
 * it and the publisher took them. That is how two videos ended up blocked by a claim from the
 * reciter's rights holder on 15 Dec.
 *
 * This is the same rule at the place the queue takes a row, and it fails closed the way the
 * Python gate does: a film that does not say where its recitation came from is refused, not
 * assumed clean. The approved list stays the data it already is, so choosing a source is still
 * one edit to that file and nothing here can widen it.
 */

/** Content types that are a film we assemble ourselves, recitation and all. */
const FILM_CONTENT_TYPES: ReadonlySet<string> = new Set(["clay_video"]);

type ApprovedSourceRecord = { id?: unknown };

function approvedIdsFromFile(value: unknown): string[] {
  const sources = (value as { sources?: unknown } | null)?.sources;
  if (!Array.isArray(sources)) return [];
  const ids: string[] = [];
  for (const entry of sources as ApprovedSourceRecord[]) {
    const id = entry?.id;
    if (typeof id === "string" && id.trim()) ids.push(id.trim());
  }
  return ids;
}

/** Every source id a film may name. Empty today: the owner has not chosen one yet. */
export const APPROVED_RECITATION_SOURCE_IDS: ReadonlySet<string> = new Set(
  approvedIdsFromFile(approvedSourcesFile),
);

export function isFilmContentType(contentType: string | null | undefined): boolean {
  return typeof contentType === "string" && FILM_CONTENT_TYPES.has(contentType.trim().toLowerCase());
}

export type RecitationSourceVerdict = { ok: true } | { ok: false; reason: string };

/**
 * Whether this queue row may publish, on the recitation question alone.
 *
 * A film answers in one of two ways: it names the approved source its recitation came from, or it
 * declares that it carries none. Anything else - a film that says nothing, or names a source that
 * is not on the list - is refused. The refusal is the point: silence is what let the last two
 * episodes through.
 */
export function inspectRecitationSource(input: {
  contentType: string | null | undefined;
  content: Record<string, unknown> | null | undefined;
}): RecitationSourceVerdict {
  if (!isFilmContentType(input.contentType)) return { ok: true };

  const content = input.content ?? {};
  const declared = content.recitationSourceId;
  const sourceId = typeof declared === "string" ? declared.trim() : "";

  if (sourceId) {
    return APPROVED_RECITATION_SOURCE_IDS.has(sourceId)
      ? { ok: true }
      : {
          ok: false,
          reason:
            "the film's recitation source '" + sourceId + "' is not in the approved list " +
            "(scripts/clay-series/recitation/approved-sources.json)",
        };
  }

  if (content.hasRecitation === false) return { ok: true };

  return {
    ok: false,
    reason:
      "the film declares no recitation source and does not say it carries no recitation; " +
      "a film with recitation needs a source from the approved list",
  };
}
