import type { FilmFormat } from "@/features/social/services/social-target-platform-defaults";

/**
 * What shape a film is, and how we know.
 *
 * The claim has to pick a target set for a row that names fewer than two platforms, and the two
 * defaults cost different things when they are wrong: guessing long-form published a 1080x1920 film
 * to the Facebook page AND to Reels on 21 December, while guessing short-form would have published
 * it once to one surface. So the answer comes from something that measured the film - the row's own
 * metadata when it says, otherwise the size the manifest declares - and when neither does, the
 * caller refuses the row rather than picking.
 */
export type FilmFormatResolution = {
  format: FilmFormat | null;
  source: "metadata" | "manifest" | null;
  manifestPath: string | null;
  /** One line a person can read: what settled it, or why nothing did. */
  reason: string;
};

const MANIFEST_PATH = /^scripts\/clay-series\/manifests\/[A-Za-z0-9._-]+\.json$/;

/**
 * Reads the manifest a row names. It is passed in rather than imported so this module never touches
 * a filesystem: the caller owns the read, this decides what the answer means, and the decision can
 * be exercised in a test without a disk.
 */
export type ManifestReader = (manifestPath: string) => string;

export function resolveQueueRowFilmFormat(
  metadata: Record<string, unknown> | null,
  readManifest: ManifestReader,
): FilmFormatResolution {
  const format = typeof metadata?.videoFormat === "string" ? metadata.videoFormat.trim().toLowerCase() : "";
  const aspect = typeof metadata?.aspectRatio === "string" ? metadata.aspectRatio.trim() : "";
  if (/short|reel|vertical/.test(format) || aspect === "9:16") {
    return { format: "vertical", source: "metadata", manifestPath: null, reason: "metadata names a vertical format" };
  }
  if (/landscape|long/.test(format) || aspect === "16:9") {
    return { format: "landscape", source: "metadata", manifestPath: null, reason: "metadata names a landscape format" };
  }

  const approval = metadata?.manualEpisodeApproval;
  const manifestPath =
    approval && typeof approval === "object" && !Array.isArray(approval)
      ? String((approval as Record<string, unknown>).manifestPath ?? "").trim()
      : "";
  if (!manifestPath || !MANIFEST_PATH.test(manifestPath)) {
    return {
      format: null,
      source: null,
      manifestPath: null,
      reason: "the row records no format and names no manifest to read one from",
    };
  }

  try {
    const raw = readManifest(manifestPath);
    const parsed = JSON.parse(raw) as { size?: unknown };
    const size = Array.isArray(parsed.size) ? parsed.size : null;
    const width = Number(size?.[0]);
    const height = Number(size?.[1]);
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      return { format: null, source: null, manifestPath, reason: "the manifest declares no usable size" };
    }
    return {
      format: height > width ? "vertical" : "landscape",
      source: "manifest",
      manifestPath,
      reason: "the manifest declares " + width + "x" + height,
    };
  } catch (error) {
    return {
      format: null,
      source: null,
      manifestPath,
      reason: "the manifest could not be read: " + (error instanceof Error ? error.message : String(error)),
    };
  }
}
