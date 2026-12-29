import { PRODUCTION_URL } from "@/lib/site";

/**
 * Every OAuth redirect URI this project registers with a provider lives here.
 *
 * The host is PRODUCTION_URL, which reads NEXT_PUBLIC_SITE_URL, so the current
 * host (zikrmediaofficial.dpdns.org) is a TEMPORARY value: the owner has decided
 * to keep it for now and move later. Providers compare the redirect URI exactly,
 * so when the host changes this file is the one edit, and every connected
 * account has to be re-authorised afterwards. Keeping the URIs in one place is
 * what makes that a checklist instead of a hunt through the handlers.
 */
export const OAUTH_REDIRECT_PATHS = {
  youtubeCreator: "/api/social/publish/youtube/callback",
  facebookCreator: "/api/social/publish/facebook/callback",
} as const;

export const OAUTH_REDIRECT_URIS = {
  googleYouTubeCreator: PRODUCTION_URL + OAUTH_REDIRECT_PATHS.youtubeCreator,
  facebookCreator: PRODUCTION_URL + OAUTH_REDIRECT_PATHS.facebookCreator,
  googleYouTube: PRODUCTION_URL + "/api/admin/social/youtube/callback",
  googleGa4: PRODUCTION_URL + "/api/admin/analytics/ga4/callback",
  facebook: PRODUCTION_URL + "/api/admin/social/facebook/callback",
  tiktok: PRODUCTION_URL + "/api/social/tiktok/callback",
} as const;
