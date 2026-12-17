import { hashMediaUrl } from "../../social/services/social-manual-episode-approval";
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

/**
 * Content types that are a film we assemble ourselves, recitation and all.
 *
 * `quran_video` belongs here. It was left out because the licensed recitation path was said to keep
 * its own approval, and what that path actually keeps is a host check in quran-credit.ts: it asks
 * whether a recording came from somewhere we recognise, not whether a licence covers it. Every
 * bundled surah published on that host check alone, with the register never consulted once.
 */
const FILM_CONTENT_TYPES: ReadonlySet<string> = new Set(["clay_video", "quran_video"]);

/** Content types whose builder writes the `.recitation.json` sidecar beside the film. */
const SIDECAR_CONTENT_TYPES: ReadonlySet<string> = new Set(["clay_video"]);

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

/**
 * The version of the register these decisions were made against.
 *
 * The file is bundled at build time, so a deploy keeps the list it was built with. Logging the version
 * makes that visible: a decision made by an older deploy says so, and the alternative is a gate that
 * looks current while judging an old list.
 */
export const APPROVED_RECITATION_REGISTER_VERSION = Number(
  (approvedSourcesFile as { version?: unknown }).version ?? 0,
);

/**
 * The source whose register entry carries the bundled copy: the recitation the app already ships.
 * The register says which set the bundled files are, so no caller has to guess or hard-code the id.
 */
export const APPROVED_BUNDLED_RECITATION_SOURCE_ID: string = (() => {
  const entries = approvedSourcesFromFile(approvedSourcesFile) as Array<
    ApprovedSourceRecord & { bundled_copy?: unknown }
  >;
  const bundled = entries.find((entry) => entry.bundled_copy != null);
  return typeof bundled?.id === "string" ? bundled.id.trim() : "";
})();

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
export function recitationSidecarUrl(videoUrl: string | null | undefined, storageUrl: string): string | null {
  if (!videoUrl || !storageUrl) return null;
  try {
    const video = new URL(videoUrl);
    const storage = new URL(storageUrl);
    const prefix = "/storage/v1/object/public/videos/clay-series/";
    if (video.protocol !== "https:" || video.origin !== storage.origin || video.username || video.password ||
        !video.pathname.startsWith(prefix) || !/^[a-z0-9_.-]+\.(mp4|mov|m4v|webm)$/i.test(video.pathname.slice(prefix.length))) return null;
    return video.origin + video.pathname.replace("/public/videos/", "/public/public-assets/")
      .replace(/\.(mp4|mov|m4v|webm)$/i, ".recitation.json");
  } catch {
    return null;
  }
}

export async function checkFilmRecitation(input: Parameters<typeof inspectRecitationSource>[0] & {
  videoUrl: string | null;
  storageUrl: string;
}, fetchImpl: typeof fetch = fetch): Promise<RecitationSourceVerdict> {
  const carriesSidecar = SIDECAR_CONTENT_TYPES.has(String(input.contentType ?? "").trim().toLowerCase());
  if (!isFilmContentType(input.contentType) || !carriesSidecar ||
      hasDeclaration(input.content) || hasDeclaration(input.metadata)) {
    return inspectRecitationSource(input);
  }
  try {
    if (!input.videoUrl || new URL(input.videoUrl).origin !== new URL(input.storageUrl).origin) {
      return { ok: false, reason: "Recitation sidecar not fetched: the film origin is not our configured storage origin." };
    }
  } catch {
    return { ok: false, reason: "Recitation sidecar not fetched: the film origin is not our configured storage origin." };
  }
  const sidecarUrl = recitationSidecarUrl(input.videoUrl, input.storageUrl);
  if (!sidecarUrl || !input.videoUrl) return { ok: false, reason: "No recitation declaration and the film is not in the configured clay film storage path." };
  const safeFetch: typeof fetch = (url, init) => fetchImpl(url, {
    ...init, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(30_000),
  });
  let sidecar: Record<string, unknown>;
  try {
    const response = await safeFetch(sidecarUrl);
    if (!response.ok) {
      const missing = response.status === 404 || (response.status === 400 &&
        (await response.json().catch(() => null))?.code === "NoSuchKey");
      if (missing) return inspectRecitationSource({ ...input, sidecarUrl });
      return { ok: false, reason: "Recitation sidecar could not be read (HTTP " + response.status + ")." };
    }
    const body: unknown = await response.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return { ok: false, reason: "Recitation sidecar is not a JSON object." };
    }
    sidecar = body as Record<string, unknown>;
  } catch {
    return { ok: false, reason: "Recitation sidecar could not be read or parsed." };
  }
  if (!validSha256(sidecar.sha256)) return { ok: false, reason: "Recitation sidecar has no valid film SHA-256." };
  let filmSha256: string;
  try {
    filmSha256 = await hashMediaUrl(input.videoUrl, async (url, init) => {
      const response = await safeFetch(url, init);
      if (response.status !== 200 || response.headers.has("content-range")) {
        throw new Error("Did not receive a complete film response.");
      }
      return response;
    });
  } catch {
    return { ok: false, reason: "Film could not be read to verify its recitation sidecar." };
  }
  return inspectRecitationSource({ ...input, sidecar, sidecarUrl, filmSha256 });
}

function validSha256(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{64}$/i.test(value);
}

function hasDeclaration(value: Record<string, unknown> | null | undefined): boolean {
  return value?.recitationSourceId != null || value?.recitationChapters != null || value?.hasRecitation != null;
}

/**
 * Whether this queue row may publish, on the recitation question alone.
 *
 * A film answers in one of two ways: it names the approved source its recitation came from, or it
 * declares that it carries none. Anything else - a film that says nothing, or names a source that
 * is not on the list - is refused. The refusal is the point: silence is what let the last two
 * episodes through.
 */
export type RecitationInspectionInput = {
  contentType: string | null | undefined;
  content: Record<string, unknown> | null | undefined;
  /** The queue row's own metadata: a handmade row has no generation request behind it, so the
   *  declaration it carries is the only one there is. */
  metadata?: Record<string, unknown> | null | undefined;
  /** The sidecar read from storage beside the film. */
  sidecar?: Record<string, unknown> | null | undefined;
  /** The URL that was looked for, so a missing sidecar can be reported as missing. */
  sidecarUrl?: string | null;
  /** SHA-256 calculated from the retrieved film bytes, never from row metadata. */
  filmSha256?: string;
};

/**
 * Whether this queue row may publish, on the recitation question alone. Every decision is logged with
 * the register version it was made against.
 */
export function inspectRecitationSource(input: RecitationInspectionInput): RecitationSourceVerdict {
  const verdict = judgeRecitationSource(input);
  const source = String(input.contentType ?? "").trim() || "(no content type)";
  console.info(
    "[recitation-approval] register v" + APPROVED_RECITATION_REGISTER_VERSION + ": " +
      (verdict.ok ? "approved" : "refused: " + verdict.reason) + " for " + source,
  );
  return verdict;
}

function judgeRecitationSource(input: RecitationInspectionInput): RecitationSourceVerdict {
  if (!isFilmContentType(input.contentType)) return { ok: true };

  const declaration = hasDeclaration(input.content) ? input.content
    : hasDeclaration(input.metadata) ? input.metadata : null;
  const sidecar = declaration ? null : input.sidecar;
  if (sidecar) {
    if (!validSha256(sidecar.sha256)) return { ok: false, reason: "Recitation sidecar has no valid film SHA-256." };
    if (!validSha256(input.filmSha256)) return { ok: false, reason: "Film hash unavailable; recitation sidecar cannot be verified." };
    if (sidecar.sha256.toLowerCase() !== input.filmSha256.toLowerCase()) {
      return { ok: false, reason: "sidecar does not match this film" };
    }
  }
  const declared = declaration?.recitationSourceId ?? sidecar?.source_id;
  const sourceId = typeof declared === "string" ? declared.trim() : "";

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
      declaration?.recitationChapters ?? sidecar?.chapters;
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

  if (declaration?.hasRecitation === false && declared == null && declaration.recitationChapters == null) return { ok: true };

  const lookedFor = typeof input.sidecarUrl === "string" && input.sidecarUrl.trim() ? input.sidecarUrl.trim() : "";
  if (lookedFor && !sidecar) {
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
