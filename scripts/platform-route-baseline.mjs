// Deliberately maintained when canonical platform route files are added or retired.
// 241 pages = the 158 Arabic-tree routes plus their 83 generated English mirrors under /en.
// The two added are /seerah and /seerah/[slug] with their English mirrors.
// The two added are the shared section landing, /sections/[group] and its English mirror.
// The one added is /tafsir/[juz]: the 30 juz reading pages.
// Both route discovery and project-integrity checks import this single source of truth.
export const EXPECTED_PLATFORM_PAGES = 244;
// 93 Next.js route handlers. The newest is /api/social/tiktok/webhook, the receiver
// TikTok requires before the developer app can be saved; it verifies the delivery
// signature and acknowledges every event with a 200.
// The last four are the video default rows the studio edits:
// /api/admin/video/look-defaults, audio-defaults, publish-defaults and
// automation-defaults, each GET and POST, all guarded by video.manage.
export const EXPECTED_PLATFORM_APIS = 93;

/**
 * Route inventory drift is a verification failure, not a warning. A new or
 * retired App Router endpoint must update this baseline deliberately.
 */
export function isPlatformRouteInventoryValid(pageCount, apiCount) {
  return (
    Number.isInteger(pageCount) &&
    Number.isInteger(apiCount) &&
    pageCount === EXPECTED_PLATFORM_PAGES &&
    apiCount === EXPECTED_PLATFORM_APIS
  );
}
