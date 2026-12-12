import { isVideoContentType } from "@/features/videos/services/video-publish-approval";
import type { SocialPlatform } from "@/features/social/services/platform-availability";

/**
 * A published film reaches YouTube and Facebook together. The queue rows carry
 * one target list per row and the publisher walks that list, so the default is
 * the pair, and a row that reaches only one platform has to say why.
 */
export const DEFAULT_VIDEO_TARGET_PLATFORMS: readonly SocialPlatform[] = ["youtube", "facebook"];
export const DEFAULT_SHORT_TARGET_PLATFORMS: readonly SocialPlatform[] = ["youtube", "facebook_reels"];

export const SINGLE_PLATFORM_JUSTIFICATION_KEY = "singlePlatformReason";
export const TARGET_PLATFORMS_DEFAULTED_KEY = "targetPlatformsDefaulted";
const MIN_JUSTIFICATION_LENGTH = 12;

function isShortForm(contentType: string, metadata: Record<string, unknown> | null): boolean {
  const format = typeof metadata?.videoFormat === "string" ? metadata.videoFormat.toLowerCase() : "";
  const aspect = typeof metadata?.aspectRatio === "string" ? metadata.aspectRatio : "";
  if (/short|reel|vertical/.test(format)) return true;
  if (aspect === "9:16" || aspect === "9x16") return true;
  return /short|reel/.test(contentType.toLowerCase());
}

export function defaultTargetPlatformsFor(
  contentType: string,
  metadata: Record<string, unknown> | null,
): SocialPlatform[] {
  if (!isVideoContentType(contentType)) return [];
  return [...(isShortForm(contentType, metadata) ? DEFAULT_SHORT_TARGET_PLATFORMS : DEFAULT_VIDEO_TARGET_PLATFORMS)];
}

export function readSinglePlatformJustification(metadata: Record<string, unknown> | null): string | null {
  const value = metadata?.[SINGLE_PLATFORM_JUSTIFICATION_KEY];
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length >= MIN_JUSTIFICATION_LENGTH ? trimmed : null;
}

export type TargetPlatformsForNewRow =
  | { ok: true; platforms: SocialPlatform[]; defaulted: boolean }
  | { ok: false; reason: "single_platform_requires_justification"; message: string };

/**
 * New rows: no list means both platforms. One platform is only accepted with a
 * written justification stored on the row, so the exception is visible in the
 * data rather than in someone's memory.
 */
export function resolveTargetPlatformsForNewRow(
  contentType: string,
  metadata: Record<string, unknown> | null,
  requested: readonly string[] | null | undefined,
): TargetPlatformsForNewRow {
  const list = Array.isArray(requested) ? requested.filter((value) => typeof value === "string" && value.length > 0) : [];
  if (list.length === 0) {
    const platforms = defaultTargetPlatformsFor(contentType, metadata);
    return platforms.length > 0
      ? { ok: true, platforms, defaulted: true }
      : { ok: false, reason: "single_platform_requires_justification", message: "A target list is required for non-video rows." };
  }
  if (list.length === 1) {
    const justification = readSinglePlatformJustification(metadata);
    if (!justification) {
      return {
        ok: false,
        reason: "single_platform_requires_justification",
        message: "A row that reaches one platform must carry metadata." + SINGLE_PLATFORM_JUSTIFICATION_KEY + ".",
      };
    }
    return { ok: true, platforms: [list[0] as SocialPlatform], defaulted: false };
  }
  return { ok: true, platforms: list as SocialPlatform[], defaulted: false };
}

export type ClaimedTargetPlatforms = {
  platforms: SocialPlatform[];
  defaulted: boolean;
  justification: string | null;
};

/**
 * Claim time: rows created before this rule, or by a path that skipped it, still
 * publish to both platforms. An explicit justification is honoured as written.
 */
export function expandTargetPlatformsForClaim(
  contentType: string,
  metadata: Record<string, unknown> | null,
  stored: readonly SocialPlatform[],
  enabledPlatforms: readonly SocialPlatform[] = [],
): ClaimedTargetPlatforms {
  const justification = readSinglePlatformJustification(metadata);
  if (stored.length >= 2) return withTikTokTarget(contentType, metadata, { platforms: [...stored], defaulted: false, justification }, enabledPlatforms);
  if (justification) return { platforms: [...stored], defaulted: false, justification };
  const defaults = defaultTargetPlatformsFor(contentType, metadata);
  if (defaults.length === 0) return { platforms: [...stored], defaulted: false, justification: null };
  const merged = [...stored];
  for (const platform of defaults) if (!merged.includes(platform)) merged.push(platform);
  return withTikTokTarget(
    contentType,
    metadata,
    { platforms: merged, defaulted: merged.length > stored.length, justification: null },
    enabledPlatforms,
  );
}

/**
 * TikTok is a target only for a short vertical video, only when the publisher run says TikTok is
 * enabled (its own env flag, off unless the workflow proved the credential), and never over a row
 * that carries a written single-platform justification. With the flag off nothing changes.
 */
function withTikTokTarget(
  contentType: string,
  metadata: Record<string, unknown> | null,
  claimed: ClaimedTargetPlatforms,
  enabledPlatforms: readonly SocialPlatform[],
): ClaimedTargetPlatforms {
  if (!enabledPlatforms.includes("tiktok")) return claimed;
  if (claimed.justification) return claimed;
  if (!isVideoContentType(contentType) || !isShortForm(contentType, metadata)) return claimed;
  if (claimed.platforms.includes("tiktok")) return claimed;
  return { ...claimed, platforms: [...claimed.platforms, "tiktok"], defaulted: true };
}
