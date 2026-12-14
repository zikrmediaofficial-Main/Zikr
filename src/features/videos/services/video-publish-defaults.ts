/**
 * النشر الافتراضي — how automatic videos are published.
 *
 * Stored in admin_settings (key `video_publish_defaults`) and read by the
 * background-jobs runner, which hands it to the publisher as
 * YOUTUBE_UPLOAD_PRIVACY. The environment variable remains the fallback for
 * deployments that set it, so this row only ever narrows or widens a deliberate
 * choice, never invents one.
 */

import { resolveYouTubeUploadPrivacy, type YouTubeUploadPrivacy } from "./youtube-upload-privacy";

export type VideoPublishDefaults = {
  /** public | unlisted | private, validated by the same resolver the publisher uses. */
  uploadPrivacy: YouTubeUploadPrivacy;
};

export function parseVideoPublishDefaults(value: unknown): VideoPublishDefaults | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const raw = record.uploadPrivacy;
  if (typeof raw !== "string") return null;
  const normalized = raw.trim().toLowerCase();
  if (normalized !== "public" && normalized !== "unlisted" && normalized !== "private") return null;
  return { uploadPrivacy: resolveYouTubeUploadPrivacy(normalized) };
}
