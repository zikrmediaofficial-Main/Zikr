export type YouTubeUploadPrivacy = "public" | "unlisted" | "private";

const ALLOWED_YOUTUBE_UPLOAD_PRIVACY = new Set<YouTubeUploadPrivacy>([
  "public",
  "unlisted",
  "private",
]);

/**
 * ZIKR publishes approved videos publicly by default. Deployments may explicitly
 * choose unlisted/private, while invalid configuration falls back to public.
 */
export function resolveYouTubeUploadPrivacy(value: unknown): YouTubeUploadPrivacy {
  const normalized = typeof value === "string" ? value.trim().toLowerCase() : "";
  return ALLOWED_YOUTUBE_UPLOAD_PRIVACY.has(normalized as YouTubeUploadPrivacy)
    ? (normalized as YouTubeUploadPrivacy)
    : "public";
}

/**
 * A row may ask for a narrower audience than the deployment default, for a film
 * that is being staged. Anything else falls back to the deployment value.
 */
export function pickYouTubeUploadPrivacy(
  deploymentValue: unknown,
  requested: unknown,
): YouTubeUploadPrivacy {
  const normalized = typeof requested === "string" ? requested.trim().toLowerCase() : "";
  return ALLOWED_YOUTUBE_UPLOAD_PRIVACY.has(normalized as YouTubeUploadPrivacy)
    ? (normalized as YouTubeUploadPrivacy)
    : resolveYouTubeUploadPrivacy(deploymentValue);
}
