import { MAX_AUTO_VIDEO_SECONDS, QURAN_MAX_VIDEO_SECONDS } from "./render-duration";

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

export function resolveVideoCatalogDuration(renderedDuration: unknown, maxDurationSeconds: number = MAX_AUTO_VIDEO_SECONDS): number {
  // The quran films record up to QURAN_MAX_VIDEO_SECONDS (90) because a chapter is one film and the
  // Reels surface allows it; every other standard video records up to 60. Without this line the
  // catalog write throws on any quran film longer than a minute, failing a render that was made.
  const maxAllowed = maxDurationSeconds === 135 ? 135
    : maxDurationSeconds === 120 ? 120
    : maxDurationSeconds === QURAN_MAX_VIDEO_SECONDS ? QURAN_MAX_VIDEO_SECONDS
    : MAX_AUTO_VIDEO_SECONDS;
  const duration = Number(renderedDuration);
  if (!Number.isFinite(duration) || duration <= 0 || duration > maxAllowed) {
    throw new RangeError(
      `Rendered video duration must be a positive number no greater than ${maxAllowed} seconds.`,
    );
  }
  return Math.max(1, Math.round(duration));
}
