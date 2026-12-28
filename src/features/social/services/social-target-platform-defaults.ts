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
/**
 * The platforms this row moved to a sibling row, so the expansion must not add them back.
 *
 * It is not `deferredPlatforms`, and the two were the same key until 2026-12-28. The quota budget
 * wrote "youtube is on a leg, do not re-add it" there, and the publish-result writer wrote "these
 * platforms failed this attempt" there as well - so one successful attempt replaced the budget's
 * record with an empty list, the next claim saw a one-platform row with nothing deferred, added
 * youtube back, and the film went to YouTube from the original as well as from its leg.
 */
export const PLATFORMS_MOVED_TO_LEG_KEY = "platformsMovedToLeg";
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
  /**
   * The film's format, when something outside metadata settled it - the manifest's declared size is
   * the usual source. Passing it is not an optimisation: a row that says nothing about its format
   * used to fall through to the long-form pair, and on 21 December that published a 1080x1920 film
   * to the Facebook page as well as to Reels. An explicit answer beats a guess even when the guess
   * is usually right.
   */
  format?: FilmFormat | null,
): SocialPlatform[] {
  if (!isVideoContentType(contentType)) return [];
  const shortForm = format ? format === "vertical" : isShortForm(contentType, metadata);
  return [...(shortForm ? DEFAULT_SHORT_TARGET_PLATFORMS : DEFAULT_VIDEO_TARGET_PLATFORMS)];
}

/** The formats a film can be. Vertical reaches Reels; landscape reaches the page. */
export type FilmFormat = "vertical" | "landscape";

/**
 * The platforms this row says, elsewhere, that it is not publishing.
 *
 * The quota budget narrows a row to the targets it can still afford and writes the YouTube leg to a
 * sibling row. Before this list existed the narrowing was invisible to the claim-time expansion, so
 * the expansion merged the platform straight back in and the film published to YouTube twice: once
 * from the narrowed row and once from the leg it had just created.
 */
export function readDeferredPlatforms(metadata: Record<string, unknown> | null): string[] {
  const raw = metadata?.deferredPlatforms;
  if (!Array.isArray(raw)) return [];
  return raw.filter((value): value is string => typeof value === "string" && value.length > 0);
}

/**
 * Record on a row that these platforms are carried by a sibling, in a key the publish path does not own.
 *
 * Merging rather than replacing, so a second deferral of the same platform - or a later one - cannot
 * lose the first. The result is metadata, not a mutation: the caller decides what to write.
 */
export function recordPlatformsMovedToLeg(
  metadata: Record<string, unknown> | null,
  platforms: readonly string[],
): Record<string, unknown> {
  const base = metadata && typeof metadata === "object" && !Array.isArray(metadata) ? metadata : {};
  const existing = readPlatformsMovedToLeg(base);
  const merged = [...new Set([...existing, ...platforms.filter((value) => typeof value === "string" && value.length > 0)])];
  return { ...base, [PLATFORMS_MOVED_TO_LEG_KEY]: merged };
}

/** The platforms this row has moved to a sibling row, in the order they were recorded. */
export function readPlatformsMovedToLeg(metadata: Record<string, unknown> | null): string[] {
  const raw = metadata?.[PLATFORMS_MOVED_TO_LEG_KEY];
  if (!Array.isArray(raw)) return [];
  return raw.filter((value): value is string => typeof value === "string" && value.length > 0);
}

/**
 * Whether the claim has to decide a target set at all. When it does, the format has to come from
 * somewhere real - metadata or the manifest - because the two defaults differ in what they cost:
 * guessing long-form publishes twice, guessing short-form publishes once to one surface.
 */
export function claimExpansionNeedsFormat(
  contentType: string,
  metadata: Record<string, unknown> | null,
  stored: readonly SocialPlatform[],
): boolean {
  if (!isVideoContentType(contentType)) return false;
  // A leg is a row that exists to carry one platform the budget moved off another row. It is
  // single-platform by design, so there is nothing to decide and nothing to widen.
  if (isDeferralLeg(metadata)) return false;
  if (stored.length >= 2) return false;
  if (readSinglePlatformJustification(metadata)) return false;
  return defaultTargetPlatformsFor(contentType, metadata).length > 0;
}

/** A row the quota budget created to carry a deferred platform. */
export function isDeferralLeg(metadata: Record<string, unknown> | null): boolean {
  const legOf = metadata?.youtubeLegOf;
  return typeof legOf === "string" && legOf.trim().length > 0;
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
  /** Platforms this expansion added, in the order it added them. Empty when it added nothing. */
  added: SocialPlatform[];
  /** Platforms it would have added but did not, because the row deferred them elsewhere. */
  suppressed: SocialPlatform[];
  /** Where the format came from when the expansion had to decide one. */
  formatSource: "metadata" | "manifest" | null;
};

/**
 * Claim time: rows created before this rule, or by a path that skipped it, still
 * publish to both platforms. An explicit justification is honoured as written.
 */
export function expandTargetPlatformsForClaim(
  contentType: string,
  metadata: Record<string, unknown> | null,
  stored: readonly SocialPlatform[],
  options: {
    format?: FilmFormat | null;
    formatSource?: "metadata" | "manifest" | null;
    /**
     * Platforms this row's content has already published on, from any row - the sibling leg is the
     * usual one. A platform that is already on the platform is not missing, whatever the row says.
     */
    alreadyPublished?: ReadonlySet<string>;
  } = {},
): ClaimedTargetPlatforms {
  const justification = readSinglePlatformJustification(metadata);
  const formatSource = options.formatSource ?? null;
  // A leg carries exactly the platform it was created for. Widening it would publish the film to
  // surfaces the budget deliberately moved it away from.
  if (isDeferralLeg(metadata)) {
    return { platforms: [...stored], defaulted: false, justification, added: [], suppressed: [], formatSource };
  }
  if (stored.length >= 2) {
    return { platforms: [...stored], defaulted: false, justification, added: [], suppressed: [], formatSource };
  }
  if (justification) {
    return { platforms: [...stored], defaulted: false, justification, added: [], suppressed: [], formatSource };
  }
  const defaults = defaultTargetPlatformsFor(contentType, metadata, options.format ?? null);
  if (defaults.length === 0) {
    return { platforms: [...stored], defaulted: false, justification: null, added: [], suppressed: [], formatSource };
  }
  const deferred = new Set<string>([
    ...readDeferredPlatforms(metadata),
    ...readPlatformsMovedToLeg(metadata),
    ...(options.alreadyPublished ? [...options.alreadyPublished] : []),
  ]);
  const merged = [...stored];
  const added: SocialPlatform[] = [];
  const suppressed: SocialPlatform[] = [];
  for (const platform of defaults) {
    if (merged.includes(platform)) continue;
    // A platform this row moved to a sibling is not missing; it is somewhere else. Adding it back
    // is how the same film published to YouTube twice on 21 December.
    if (deferred.has(platform)) {
      suppressed.push(platform);
      continue;
    }
    merged.push(platform);
    added.push(platform);
  }
  return {
    platforms: merged,
    defaulted: merged.length > stored.length,
    justification: null,
    added,
    suppressed,
    formatSource,
  };
}
