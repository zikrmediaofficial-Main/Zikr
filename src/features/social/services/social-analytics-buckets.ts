/**
 * Per-platform analytics buckets for the social control room.
 *
 * A bucket exists only where something was measured. A platform with no
 * connection and no delivered post is "unknown", and unknown must not render as
 * a number: the analytics face says "الأرقام غير المتاحة لا تُعرض كأصفار" and
 * then printed 0 posts, 0 views, 0 likes for a page that was never connected,
 * which reads as a measured zero and is a different claim.
 *
 * A platform that did deliver posts keeps its measured counters even after its
 * connection drops: that history happened, and hiding it would lose real data.
 */

export type SocialPlatformCounters = {
  posts: number;
  views: number;
  likes: number;
  comments: number;
  shares: number;
};

export type SocialPlatformAnalytics = {
  youtube: SocialPlatformCounters | null;
  facebook: SocialPlatformCounters | null;
  facebook_reels: SocialPlatformCounters | null;
};

export type SocialPlatformConnections = {
  youtube: boolean;
  facebook: boolean;
  facebook_reels: boolean;
};

export function emptyCounters(): SocialPlatformCounters {
  return { posts: 0, views: 0, likes: 0, comments: 0, shares: 0 };
}

/**
 * The counters to publish for each platform: measured when the platform is
 * connected or has delivered posts, null when nothing is known at all.
 */
export function publishablePlatformAnalytics(
  counters: Record<string, SocialPlatformCounters>,
  connected: SocialPlatformConnections,
): SocialPlatformAnalytics {
  const pick = (platform: keyof SocialPlatformConnections) => {
    const value = counters[platform] ?? emptyCounters();
    if (connected[platform]) return value;
    return value.posts > 0 ? value : null;
  };
  return {
    youtube: pick("youtube"),
    facebook: pick("facebook"),
    facebook_reels: pick("facebook_reels"),
  };
}
