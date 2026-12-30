import { MAX_AUTO_VIDEO_SECONDS } from "./render-duration";
import { allowedRenderEnvelopeSeconds } from "./duration-ceilings";

export type VideoResolution = "1080x1920" | "1920x1080";

/**
 * Keep the render surface bounded to the two resolutions accepted by the
 * automated-video QA and public publishing contracts. Reject arbitrary
 * dimensions before FFmpeg or an external provider allocates resources.
 */
export function resolveVideoResolution(
  resolution: unknown,
  videoFormat: unknown,
): VideoResolution {
  if (resolution !== undefined && resolution !== null && typeof resolution !== "string") {
    throw new TypeError("Video resolution must be a string.");
  }

  if (videoFormat !== undefined && videoFormat !== null && videoFormat !== "") {
    if (typeof videoFormat !== "string" || !["vertical", "horizontal"].includes(videoFormat.trim().toLowerCase())) {
      throw new TypeError("Video format must be vertical or horizontal.");
    }
  }

  const normalizedResolution = typeof resolution === "string" ? resolution.trim() : "";
  const normalizedFormat = typeof videoFormat === "string" ? videoFormat.trim().toLowerCase() : "";

  if (normalizedResolution) {
    if (normalizedResolution !== "1080x1920" && normalizedResolution !== "1920x1080") {
      throw new RangeError("Unsupported video resolution; use 1080x1920 or 1920x1080.");
    }
    const resolutionFormat = normalizedResolution === "1920x1080" ? "horizontal" : "vertical";
    if (normalizedFormat && normalizedFormat !== resolutionFormat) {
      throw new RangeError("Video resolution does not match the selected video format.");
    }
    return normalizedResolution;
  }

  return normalizedFormat === "horizontal" ? "1920x1080" : "1080x1920";
}

/**
 * The catalog's integer duration must describe the rendered media, not the
 * requested target duration stored on the generation request.
 */
/**
 * The length a request row records once its render finished.
 *
 * `video_generation_requests.duration` is written when a request is created, so it holds the
 * length someone asked for. A render does not have to produce that: the quran films asked for 25
 * seconds and came out 30.14, because the renderer sizes the film from the audio file rather than
 * from the request. A column named `duration` that holds an intention is a trap for the next
 * reader - a report, an audit, an admin list - so the measured length goes there once it exists
 * and the intention is kept in `content.requestedDurationSeconds`, under a name that says what it
 * is. A length is measured, not intended.
 *
 * Rounding matches `resolveVideoCatalogDuration` so the request row and the catalog row for one
 * film do not disagree by a second. Unlike that function this does not enforce the ceiling: a
 * render that came out too long is still a fact about the file, and refusing to record it would
 * leave the intention in place.
 */
export function measuredRequestDurationSeconds(renderedDuration: unknown): number | null {
  const duration = Number(renderedDuration);
  if (!Number.isFinite(duration) || duration <= 0) return null;
  return Math.max(1, Math.round(duration));
}

export function resolveVideoCatalogDuration(renderedDuration: unknown, maxDurationSeconds: number | null = MAX_AUTO_VIDEO_SECONDS): number {
  // The catalog records a film up to the envelope its class declares, and those envelopes are the
  // duration table's - a quran film records up to 300 because a chapter is one film, a layl film up
  // to the programme's 180, everything else at its own ceiling. This list used to be written here as
  // 135, 120 and the quran ceiling, so the catalog write threw on any film its class allowed but the
  // list did not, failing a render that had already been made.
  const envelopes = allowedRenderEnvelopeSeconds();
  const duration = Number(renderedDuration);
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new RangeError(`Rendered video duration must be a positive number; got ${String(renderedDuration)}.`);
  }
  // The catalog's own column has no ceiling: public.videos.duration is a nullable integer with no CHECK,
  // and rows over 60 seconds exist up to 3600. A class ceiling is therefore a fact to check when it is
  // known, not a limit the column imposes - so `null` means "this film has no class ceiling", and the
  // measured length is what gets recorded.
  if (maxDurationSeconds === null) return Math.max(1, Math.round(duration));
  // A class whose envelope this list does not carry used to be recorded at MAX_AUTO_VIDEO_SECONDS, so a
  // film's ceiling silently became 60 because a list did not mention its class - and 60 is a ceiling for
  // auto-generated clips, not for a several-minute episode. An unknown envelope is a refusal with a name.
  if (!envelopes.includes(maxDurationSeconds)) {
    throw new RangeError(
      `Duration envelope ${maxDurationSeconds}s is not one the catalog accepts (${envelopes.join(", ")}). ` +
        `Refusing rather than recording this film at ${MAX_AUTO_VIDEO_SECONDS}s, a ceiling from a different family of film.`,
    );
  }
  if (duration > maxDurationSeconds) {
    throw new RangeError(
      `Rendered video duration must be a positive number no greater than ${maxDurationSeconds} seconds.`,
    );
  }
  return Math.max(1, Math.round(duration));
}
