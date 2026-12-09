/**
 * Facebook video distribution policy (owner decision, Telegram 30969305):
 * stop static template renders on Facebook only. YouTube and Instagram are unchanged.
 * Flip this single flag to allow template renders on Facebook again.
 */
export const FACEBOOK_ALLOW_TEMPLATE_VIDEOS = false;

export function isTemplateRenderProvider(provider: unknown): boolean {
  return typeof provider !== "string" || provider.trim() === "" || provider.trim() === "template";
}

export function shouldTargetFacebookVideo(provider: unknown, allowTemplate = FACEBOOK_ALLOW_TEMPLATE_VIDEOS): boolean {
  return allowTemplate || !isTemplateRenderProvider(provider);
}
