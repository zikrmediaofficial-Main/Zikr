/**
 * Facebook video distribution policy.
 *
 * History, so the rule is not silently re-litigated:
 * - Telegram 30969305 (5 December): stop static template renders on Facebook only.
 *   YouTube and Instagram were unchanged.
 * - Telegram 87487623 (10 December): the owner reversed that decision and asked for
 *   Facebook reels again. This flag is the single switch; the only enforcement
 *   point is scripts/jobs/template-video-automation.ts when it builds the queue
 *   targets, so flipping it here restores template renders to Facebook reels.
 */
export const FACEBOOK_ALLOW_TEMPLATE_VIDEOS = true;

export function isTemplateRenderProvider(provider: unknown): boolean {
  return typeof provider !== "string" || provider.trim() === "" || provider.trim() === "template";
}

export function shouldTargetFacebookVideo(provider: unknown, allowTemplate = FACEBOOK_ALLOW_TEMPLATE_VIDEOS): boolean {
  return allowTemplate || !isTemplateRenderProvider(provider);
}
