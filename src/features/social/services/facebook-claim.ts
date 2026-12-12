import { isVideoContentType } from "@/features/videos/services/video-publish-approval";
import { defaultTargetPlatformsFor } from "@/features/social/services/social-target-platform-defaults";
import type { SocialPlatform } from "@/features/social/services/platform-availability";

/**
 * Claiming a published film for Facebook.
 *
 * Why it exists: films that were queued with a YouTube-only target list went
 * live on YouTube and never reached Facebook, because the row said one platform
 * and nothing went back to ask for the other. Re-uploading them would publish a
 * second YouTube copy, which is worse than the gap, so the repair is to claim the
 * row that already published: add the Facebook surface to its target list and let
 * the publisher do the rest.
 *
 * The rule that keeps it safe is the first check below: a row that already has a
 * Facebook result with a remote id is refused, never re-sent. A duplicate reel is
 * worse than a missing one, and the two reels already live on the Page are the
 * reason this guard is not optional.
 */

export type FacebookClaimReason =
  | "not_a_video"
  | "no_facebook_surface"
  | "not_published_on_youtube"
  | "already_on_facebook";

export type FacebookClaimPlan =
  | { ok: true; platform: "facebook" | "facebook_reels"; targets: SocialPlatform[] }
  | { ok: false; reason: FacebookClaimReason; detail?: string };

type PlatformResult = { ok?: unknown; remoteId?: unknown };

function resultFor(metadata: Record<string, unknown> | null, platform: string): PlatformResult | null {
  const results = metadata?.platformResults;
  if (!results || typeof results !== "object" || Array.isArray(results)) return null;
  const value = (results as Record<string, unknown>)[platform];
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as PlatformResult;
}

function publishedRemoteId(metadata: Record<string, unknown> | null, platform: string): string | null {
  const result = resultFor(metadata, platform);
  if (!result || result.ok !== true) return null;
  const remoteId = typeof result.remoteId === "string" ? result.remoteId.trim() : "";
  return remoteId.length > 0 ? remoteId : null;
}

export function planFacebookClaim(input: {
  contentType: string;
  metadata: Record<string, unknown> | null;
  targetPlatforms: readonly string[] | null;
}): FacebookClaimPlan {
  if (!isVideoContentType(input.contentType)) return { ok: false, reason: "not_a_video" };

  const surface = defaultTargetPlatformsFor(input.contentType, input.metadata).find(
    (platform): platform is "facebook" | "facebook_reels" => platform === "facebook" || platform === "facebook_reels",
  );
  if (!surface) return { ok: false, reason: "no_facebook_surface" };

  // Refuse before anything else: a live Facebook copy of this row must never be
  // published a second time, whichever surface it used.
  for (const platform of ["facebook", "facebook_reels"] as const) {
    const remoteId = publishedRemoteId(input.metadata, platform);
    if (remoteId) return { ok: false, reason: "already_on_facebook", detail: remoteId };
  }

  // Claiming only makes sense for a row that already published somewhere; the
  // YouTube id is what proves it, and it is also what the operator sees.
  const youtubeRemoteId = publishedRemoteId(input.metadata, "youtube");
  if (!youtubeRemoteId) return { ok: false, reason: "not_published_on_youtube" };

  const stored = Array.isArray(input.targetPlatforms)
    ? (input.targetPlatforms.filter((platform): platform is SocialPlatform => typeof platform === "string"))
    : [];
  const targets = stored.includes(surface) ? [...stored] : [...stored, surface];
  return { ok: true, platform: surface, targets };
}
