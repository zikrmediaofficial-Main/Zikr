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

type ApprovedSourceRecord = {
  id?: unknown;
  usable_chapters?: unknown;
};

type ChapterRange = readonly [number, number];

function approvedSourcesFromFile(value: unknown): ApprovedSourceRecord[] {
  const sources = (value as { sources?: unknown } | null)?.sources;
  if (!Array.isArray(sources)) return [];
  return (sources as ApprovedSourceRecord[]).filter(
    (entry) => typeof entry?.id === "string" && entry.id.trim().length > 0,
  );
}

function usableRangesOf(entry: ApprovedSourceRecord): ChapterRange[] {
  if (!Array.isArray(entry.usable_chapters)) return [];
  const ranges: ChapterRange[] = [];
  for (const value of entry.usable_chapters) {
    if (!Array.isArray(value) || value.length !== 2) continue;
    const [from, to] = value;
    if (typeof from !== "number" || typeof to !== "number") continue;
    if (!Number.isInteger(from) || !Number.isInteger(to) || from > to) continue;
    ranges.push([from, to]);
  }
  return ranges;
}

/** Every source id a film may name. */
export const APPROVED_RECITATION_SOURCE_IDS: ReadonlySet<string> = new Set(
  approvedSourcesFromFile(approvedSourcesFile).map((entry) => String(entry.id).trim()),
);

/** The chapters each approved source may be used for, as inclusive ranges. */
export const APPROVED_RECITATION_CHAPTERS: ReadonlyMap<string, readonly ChapterRange[]> = new Map(
  approvedSourcesFromFile(approvedSourcesFile).map((entry) => [
    String(entry.id).trim(),
    usableRangesOf(entry),
  ]),
);

function chapterIsUsable(sourceId: string, chapter: number): boolean {
  const ranges = APPROVED_RECITATION_CHAPTERS.get(sourceId) ?? [];
  return ranges.some(([from, to]) => chapter >= from && chapter <= to);
}

export function isFilmContentType(contentType: string | null | undefined): boolean {
  return typeof contentType === "string" && FILM_CONTENT_TYPES.has(contentType.trim().toLowerCase());
}

export type RecitationSourceVerdict = { ok: true } | { ok: false; reason: string };

/**
 * Where a film's sidecar lives: beside the film, same prefix, `.recitation.json`.
 *
 * The builder writes it next to the output, so once the film is in storage the declaration travels
 * with the artefact. Keying the gate to the object that produced the film is what makes the
 * handmade path need nobody to remember a field.
 */
export function recitationSidecarUrl(videoUrl: string | null | undefined): string | null {
  if (typeof videoUrl !== "string" || !videoUrl.trim()) return null;
  const trimmed = videoUrl.trim().split("#")[0].split("?")[0];
  const match = /^(.*)\.(mp4|mov|m4v|webm)$/i.exec(trimmed);
  if (!match) return null;
  const stem = match[1];

  // The film bucket only accepts video mime types, so a .json sidecar cannot be stored beside the
  // film there: measured on 2026-12-15, an application/json upload to `videos` is rejected with
  // 415 invalid_mime_type, while the same object in `public-assets` uploads and serves as
  // application/json. So the sidecar lives at the same path in public-assets.
  const storage = /^(https?:\/\/[^/]+)\/storage\/v1\/object\/public\/videos\/(.+)$/.exec(stem);
  if (storage) {
    return storage[1] + "/storage/v1/object/public/public-assets/" + storage[2] + ".recitation.json";
  }
  return stem + ".recitation.json";
}

/**
 * Read that sidecar. Returns null when it is missing or unreadable, which the gate reports as a
 * missing sidecar rather than as a silent pass.
 */
export async function fetchRecitationSidecar(
  videoUrl: string | null | undefined,
): Promise<Record<string, unknown> | null> {
  const url = recitationSidecarUrl(videoUrl);
  if (!url) return null;
  try {
    const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (!response.ok) return null;
    const body = (await response.json()) as unknown;
    return body && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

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
  /** The queue row's own metadata: a handmade row has no generation request behind it, so the
   *  declaration it carries is the only one there is. */
  metadata?: Record<string, unknown> | null | undefined;
  /** The sidecar read from storage beside the film. */
  sidecar?: Record<string, unknown> | null | undefined;
  /** The URL that was looked for, so a missing sidecar can be reported as missing. */
  sidecarUrl?: string | null;
  /** The film hashes this row vouches for: the approval's file hash, or the request's own. */
  filmHashes?: ReadonlyArray<string | null | undefined> | null;
}): RecitationSourceVerdict {
  if (!isFilmContentType(input.contentType)) return { ok: true };

  const content = input.content ?? {};
  const metadata = input.metadata ?? {};
  const sidecar = input.sidecar ?? {};
  const declared = content.recitationSourceId ?? metadata.recitationSourceId ?? sidecar.source_id;
  const sourceId = typeof declared === "string" ? declared.trim() : "";

  // A sidecar found by name can outlive the film it was written for: a re-render that overwrites
  // the video and leaves the sidecar behind hands the new film the old declaration. The hash in
  // the sidecar is what ties the two together, so a mismatch is its own refusal with its own fix.
  const sidecarHash = typeof sidecar.sha256 === "string" ? sidecar.sha256.trim().toLowerCase() : "";
  if (sidecarHash) {
    const known = (input.filmHashes ?? [])
      .map((value) => (typeof value === "string" ? value.trim().toLowerCase() : ""))
      .filter((value) => value.length > 0);
    if (known.length === 0) {
      return {
        ok: false,
        reason:
          "the sidecar records film " + sidecarHash.slice(0, 12) +
          " but this row vouches for no film hash, so the pairing cannot be checked",
      };
    }
    if (!known.includes(sidecarHash)) {
      return {
        ok: false,
        reason:
          "sidecar does not match this film: it records " + sidecarHash.slice(0, 12) +
          " and the row vouches for " + known.map((value) => value.slice(0, 12)).join(", "),
      };
    }
  }

  if (sourceId) {
    if (!APPROVED_RECITATION_SOURCE_IDS.has(sourceId)) {
      return {
        ok: false,
        reason:
          "the film's recitation source '" + sourceId + "' is not in the approved list " +
          "(scripts/clay-series/recitation/approved-sources.json)",
      };
    }
    // The source id is half the question. A film can name an approved source and still recite a
    // chapter that source has excluded, so the chapters it declares are checked against the band
    // the approved entry carries. A film that names a source and no chapters is cannot-tell.
    const declaredChapters =
      content.recitationChapters ?? metadata.recitationChapters ?? sidecar.chapters;
    if (!Array.isArray(declaredChapters) || declaredChapters.length === 0) {
      return {
        ok: false,
        reason:
          "the film names an approved source but does not declare which chapters it recites; " +
          "the band cannot be checked without them",
      };
    }
    for (const value of declaredChapters) {
      if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 114) {
        return {
          ok: false,
          reason: "the film declares a chapter that is not a surah number: " + String(value),
        };
      }
      if (!chapterIsUsable(sourceId, value)) {
        return {
          ok: false,
          reason:
            "the film recites chapter " + value + ", which source '" + sourceId +
            "' is not approved for (usable: " +
            (APPROVED_RECITATION_CHAPTERS.get(sourceId) ?? [])
              .map(([from, to]) => (from === to ? String(from) : from + "-" + to))
              .join(", ") + ")",
        };
      }
    }
    return { ok: true };
  }

  if (content.hasRecitation === false || metadata.hasRecitation === false) return { ok: true };

  const lookedFor = typeof input.sidecarUrl === "string" && input.sidecarUrl.trim() ? input.sidecarUrl.trim() : "";
  if (lookedFor) {
    return {
      ok: false,
      reason:
        "no recitation sidecar beside the film (looked for " + lookedFor + ") and the row declares " +
        "nothing, so there is no source to check against the approved list. A film cut before the " +
        "sidecar existed will hit this: the fix is to name its source and the chapters it recites on " +
        "the row, and if the recitation is one no approved source covers, no sidecar will make it " +
        "publishable",
    };
  }

  return {
    ok: false,
    reason:
      "the film declares no recitation source and does not say it carries no recitation; " +
      "a film with recitation needs a source from the approved list",
  };
}
