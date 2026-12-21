import {
  APPROVED_RECITATION_SOURCES,
} from "@/features/videos/data/approved-sources.generated";
import { BUNDLED_QURAN_URL_SCHEME } from "@/features/videos/services/bundled-quran-audio";
const ALLOWED_NARRATION_MIME_TYPES = new Set([
  "audio/mpeg",
  "audio/mp3",
  "audio/mp4",
  "audio/x-m4a",
  "audio/wav",
  "audio/x-wav",
  "audio/ogg",
  "audio/webm",
]);
const ALLOWED_NARRATION_EXTENSIONS = new Set([".mp3", ".m4a", ".wav", ".ogg", ".webm"]);
export const MAX_ADMIN_NARRATION_BYTES = 15 * 1024 * 1024;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

export type ParsedAdminNarrationAssetUrl = { url: string; publicId: string };

export function parseAdminNarrationAssetUrl(
  value: unknown,
  cloudName: string | null | undefined,
): ParsedAdminNarrationAssetUrl | null {
  if (typeof value !== "string" || !value.trim() || !cloudName?.trim()) return null;
  try {
    const url = new URL(value.trim());
    if (
      url.protocol !== "https:" ||
      url.hostname !== "res.cloudinary.com" ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.port
    ) return null;

    const parts = url.pathname.split("/").filter(Boolean);
    if (parts[0] !== cloudName.trim() || parts[1] !== "video" || parts[2] !== "upload") return null;
    const mediaParts = parts.slice(3);
    const version = mediaParts[0] ?? "";
    if (/^v\d+$/.test(version)) mediaParts.shift();

    const fileName = mediaParts.pop() ?? "";
    const dot = fileName.lastIndexOf(".");
    const extension = dot > 0 ? fileName.slice(dot).toLowerCase() : "";
    const publicId = [...mediaParts, dot > 0 ? fileName.slice(0, dot) : fileName].join("/");
    const uuid = "[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";
    if (!ALLOWED_NARRATION_EXTENSIONS.has(extension) || !new RegExp("^audio-human-" + uuid + "$", "i").test(publicId)) {
      return null;
    }
    return { url: url.toString(), publicId };
  } catch {
    return null;
  }
}

/** The surah id a bundled chapter URL names, or null when the value is not one. */
export function bundledSurahFromAudioUrl(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = /^bundled-quran:\/\/surah\/(\d{3})$/.exec(value.trim());
  if (!match) return null;
  const surahId = Number(match[1]);
  return Number.isInteger(surahId) && surahId >= 1 && surahId <= 114 ? surahId : null;
}

/**
 * A quran render may only use the bundled CC0 chapter file. Per-ayah CDN audio is gone: the
 * rights record rejects that source, so a row that still carries a CDN URL is not a source of
 * audio for a render, it is a row that has to be rewritten. Resolving it here would put the
 * rejected recording back into a film under a credit that names a different reciter.
 */

export type ResolvedVideoAudioSource =
  | { kind: "quran"; url: string }
  | { kind: "human_recording"; url: string; publicId: string; mediaAssetId: string | null };

export function resolveVideoAudioSource(input: {
  category: string;
  audioUrl: unknown;
  audioSource: unknown;
  audioMediaAssetId: unknown;
  cloudinaryCloudName?: string | null;
  surahId: unknown;
  ayahNumber: unknown;
}): ResolvedVideoAudioSource | null {
  if (input.category === "quran") {
    if (input.audioSource === "human_recording") return null;
    // A bundled chapter file is canonical for its own surah, and for nothing else. The URL
    // shape is checked here rather than imported from the videos feature so this media
    // helper keeps no dependency on it.
    const bundledSurahId = bundledSurahFromAudioUrl(input.audioUrl);
    if (bundledSurahId !== null && bundledSurahId === Number(input.surahId)) {
      return { kind: "quran", url: String(input.audioUrl).trim() };
    }
    // Nothing else resolves. A per-ayah CDN URL used to be accepted here as canonical, which is
    // how a rejected source could still reach a render; the bundled file in the checkout is now
    // the only way quran audio enters one.
    return null;
  }
  if (input.audioSource !== "human_recording") return null;
  const parsed = parseAdminNarrationAssetUrl(input.audioUrl, input.cloudinaryCloudName);
  if (!parsed) return null;
  const mediaAssetId = typeof input.audioMediaAssetId === "string" ? input.audioMediaAssetId.trim() : "";
  return { kind: "human_recording", url: parsed.url, publicId: parsed.publicId, mediaAssetId: mediaAssetId || null };
}

export function isReadyAdminNarrationAsset(
  value: unknown,
  expected: { assetId?: string | null; url: string; publicId: string; uploaderId: string },
): boolean {
  if (!isRecord(value) || !isRecord(value.metadata)) return false;
  const metadata = value.metadata;
  const sizeBytes = Number(value.size_bytes);
  const mimeType = typeof value.mime_type === "string" ? value.mime_type : "";
  return (
    typeof value.id === "string" &&
    (!expected.assetId || value.id === expected.assetId) &&
    value.url === expected.url &&
    value.storage_path === expected.publicId &&
    value.media_type === "audio" &&
    value.asset_type === "audio" &&
    value.mime_type === metadata.content_type &&
    ALLOWED_NARRATION_MIME_TYPES.has(mimeType) &&
    Number.isFinite(sizeBytes) &&
    sizeBytes > 0 &&
    sizeBytes <= MAX_ADMIN_NARRATION_BYTES &&
    value.created_by === expected.uploaderId &&
    value.published === false &&
    metadata.provider === "cloudinary" &&
    metadata.cloudinary_public_id === expected.publicId &&
    metadata.purpose === "video_generation_narration" &&
    metadata.upload_state === "ready" &&
    metadata.audit_recorded === true &&
    metadata.uploaded_by === expected.uploaderId
  );
}

/**
 * The rights check the publish path never had.
 *
 * The build-side gate refuses an unregistered recitation before a film is made, but publish is where an
 * existing row becomes a dispatched video, and until now nothing there read the register at all: a film on
 * a recording we have no right to could be queued, go green and publish. Being wrong here is the one
 * failure a takedown does not repair, so this refuses rather than warns, and it refuses by name.
 *
 * It reads the register through the generated module, which is produced from the same JSON the build reads
 * and compared field by field in a test, so the two cannot drift without a named failure.
 */
export type ApprovedAudioSourceVerdict =
  | { ok: true; sourceId: string }
  | { ok: false; reason: string };

/** The rights fields a register entry must carry, by the names the register uses. */
export function missingRightsFields(source: { licence?: unknown; licenceUrl?: unknown }): string[] {
  return (["licence", "licenceUrl"] as const).filter((field) => {
    const value = (source as Record<string, unknown>)[field];
    return typeof value !== "string" || value.trim().length === 0;
  });
}

export function assertApprovedAudioSource(input: {
  /** The source id recorded on the film's request, e.g. `aqib-azeez-cc0`. */
  sourceId: unknown;
  /** Every audio URL the film plays: the recitation, plus any narration bed. */
  urls: readonly unknown[];
}): ApprovedAudioSourceVerdict {
  const sourceId = typeof input.sourceId === "string" ? input.sourceId.trim() : "";
  if (!sourceId) {
    return { ok: false, reason: "the film names no recitation source, so its rights cannot be checked" };
  }
  // Resolve the id through the register's aliases before calling it unregistered: a row that names
  // wikimedia-commons-bundled names aqib-azeez-cc0, the same source under an older spelling.
  const source = APPROVED_RECITATION_SOURCES.find(
    (candidate) =>
      candidate.id === sourceId ||
      ((candidate as { aliases?: readonly string[] }).aliases ?? []).includes(sourceId),
  );
  if (!source) {
    return {
      ok: false,
      reason:
        `the film's recitation source "${sourceId}" is not in the rights register (` +
        APPROVED_RECITATION_SOURCES.map((candidate) => candidate.id).join(", ") +
        "), so it has no licence we can point at",
    };
  }
  // A source that loads and cannot say what licenses it is worse than one that refuses to load: the
  // film would dispatch on a name, with nothing to point at. The register is generated, so a missing
  // field here means the register lost it, and the refusal names the field rather than the id alone.
  const missingRights = missingRightsFields(source);
  if (missingRights.length > 0) {
    return {
      ok: false,
      reason:
        `the rights register holds ${source.id} but records no ${missingRights.join(" or ")} for it, ` +
        "so the film cannot point at a licence",
    };
  }
  const urls = input.urls.filter((value): value is string => typeof value === "string" && value.trim().length > 0);
  if (urls.length === 0) {
    return { ok: false, reason: `the film names ${sourceId} but plays no audio, so there is nothing to check against the register` };
  }
  // The register's own host list first, and only then the host of source_url. The QF entry names four
  // hosts and its source_url names one, so deriving the list from source_url refused a row playing
  // everyayah.com at dispatch while the publish-side judge approved it - the same row, on 2026-12-20.
  const recordedHosts: string[] = ((source as { audioHosts?: readonly string[] }).audioHosts ?? [])
    .map((host) => String(host).trim().toLowerCase())
    .filter((host) => host.length > 0);
  let fallbackHost: string | null = null;
  try {
    fallbackHost = source.sourceUrl ? new URL(source.sourceUrl).hostname.toLowerCase() : null;
  } catch {
    fallbackHost = null;
  }
  const allowedHosts = recordedHosts.length > 0 ? recordedHosts : fallbackHost ? [fallbackHost] : [];
  for (const url of urls) {
    if (url.startsWith(BUNDLED_QURAN_URL_SCHEME + "://")) continue; // our own bundled copy of an approved source
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return { ok: false, reason: `the film plays "${url}", which is not a URL the register can be checked against` };
    }
    if (parsed.protocol !== "https:") {
      return { ok: false, reason: `the film plays ${parsed.protocol}//${parsed.host}, which is not https` };
    }
    const host = parsed.hostname.toLowerCase();
    const onRecordedHost = allowedHosts.some((allowed) => host === allowed || host.endsWith("." + allowed));
    if (!onRecordedHost) {
      return {
        ok: false,
        reason:
          `the film plays ${parsed.hostname}, which is not the host of the approved source ${sourceId}` +
          (allowedHosts.length > 0
            ? ` (hosts the register records: ${allowedHosts.join(", ")})`
            : " (the source records no hosts at all)"),
      };
    }
  }
  return { ok: true, sourceId };
}

/**
 * What a film's own record says produced its audio.
 *
 * The producing step writes `content.audio` when it writes the audio: `kind` says what the film carries
 * (`arabic_tts_narration` for the voice step, `verified_quran_recitation` for a recording) and `sourceKind`
 * says where it came from (`arabic_tts`, `quran_ayah_cdn`). That is a value the step emits, not a value a
 * person types onto a row, which is the only kind of provenance worth reading: a typed declaration is true
 * today and uncheckable tomorrow, and the next row gets it by copy.
 */
export type FilmAudioProvenance = {
  /** content.audio.kind, as the producing step wrote it. */
  kind?: unknown;
  /** content.audio.sourceKind, as the producing step wrote it. */
  sourceKind?: unknown;
};

/** The kinds the voice step writes when it generates the narration itself. */
const TTS_AUDIO_KINDS = new Set(["arabic_tts_narration"]);
const TTS_SOURCE_KINDS = new Set(["arabic_tts"]);

function provenanceField(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

/**
 * Whether a film is in the register's scope at all.
 *
 * The rule the register enforces is "a film must not play a recording whose rights we cannot show". It is
 * not "every film must name a recitation source", and the difference is every film whose audio our own
 * voice step produced: there is no recording to license, so there is nothing for the register to check.
 * The build-side gate has known this since December - it once refused a Friday dua for having no licence on
 * audio it does not use - and the publish-side gate never learned it, so it refused TTS films for naming no
 * recitation source on 2026-12-20 (rows 57c0230e, 1de536df, 78921677).
 *
 * The order matters and it fails closed:
 *  - a declared source id is a recitation, whatever else the row says;
 *  - a URL on a host the register records, or our own bundled copy, is a recitation even when the row
 *    declares nothing, because the film is playing one;
 *  - only then does producer-written TTS provenance take the film out of scope;
 *  - anything else is unknown, and unknown is refused rather than assumed to be narration.
 */
export type FilmAudioScope =
  | { kind: "recitation"; sourceId: string }
  | { kind: "narration" }
  | { kind: "unknown" };

export function filmAudioScope(input: {
  sourceId: unknown;
  urls: readonly unknown[];
  provenance?: FilmAudioProvenance | null;
}): FilmAudioScope {
  const sourceId = typeof input.sourceId === "string" ? input.sourceId.trim() : "";
  if (sourceId) return { kind: "recitation", sourceId };

  const urls = input.urls.filter((value): value is string => typeof value === "string" && value.trim().length > 0);
  const registerHosts: string[] = APPROVED_RECITATION_SOURCES.flatMap((source) => {
    const recorded = ((source as { audioHosts?: readonly string[] }).audioHosts ?? []).map((host) =>
      String(host).trim().toLowerCase(),
    );
    const hosts = [...recorded];
    try {
      if (source.sourceUrl) hosts.push(new URL(source.sourceUrl).hostname.toLowerCase());
    } catch {
      // A source_url the register cannot parse adds no host; the entry's own audioHosts still apply.
    }
    return hosts.filter((host) => host.length > 0);
  });
  for (const url of urls) {
    if (url.startsWith(BUNDLED_QURAN_URL_SCHEME + "://")) return { kind: "recitation", sourceId: "" };
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      continue;
    }
    const host = parsed.hostname.toLowerCase();
    if (registerHosts.some((allowed) => host === allowed || host.endsWith("." + allowed))) {
      return { kind: "recitation", sourceId: "" };
    }
  }

  const kind = provenanceField(input.provenance?.kind);
  const sourceKind = provenanceField(input.provenance?.sourceKind);
  if (TTS_AUDIO_KINDS.has(kind) || TTS_SOURCE_KINDS.has(sourceKind)) return { kind: "narration" };
  return { kind: "unknown" };
}

/**
 * The rights check a finished film passes, scoped to the rule the register actually enforces.
 *
 * A film whose audio our voice step produced passes: there is no recording and so no licence to show. A film
 * that plays a recitation goes through the register exactly as before. A film that records neither - no
 * source id, no producer-written provenance - is refused, because "nobody recorded what this is" is not
 * evidence that the audio is ours.
 */
/** The source id a narration film reports, so a pass always names what it was measured against. */
export const TTS_NARRATION_SOURCE_ID = "tts-narration";

export function assertFilmAudioRights(input: {
  sourceId: unknown;
  urls: readonly unknown[];
  provenance?: FilmAudioProvenance | null;
}): ApprovedAudioSourceVerdict {
  const scope = filmAudioScope(input);
  if (scope.kind === "narration") return { ok: true, sourceId: TTS_NARRATION_SOURCE_ID };
  if (scope.kind === "unknown") {
    return {
      ok: false,
      reason:
        "the film records no audio provenance: nothing on the row says whether its audio is a recording or " +
        "narration our own voice step produced, so its rights cannot be checked",
    };
  }
  return assertApprovedAudioSource({ sourceId: input.sourceId, urls: input.urls });
}

/** The provenance block a row carries, read off the record the producing step wrote. */
export function audioProvenanceFromRecord(value: unknown): FilmAudioProvenance | null {
  if (!isRecord(value)) return null;
  const kind = typeof value.kind === "string" ? value.kind : undefined;
  const sourceKind = typeof value.sourceKind === "string" ? value.sourceKind : undefined;
  if (!kind && !sourceKind) return null;
  return { kind, sourceKind };
}
