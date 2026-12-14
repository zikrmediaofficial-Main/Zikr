// Deliberately maintained when canonical platform route files are added or retired.
// 246 pages = the Arabic tree plus its generated English mirrors under /en; the count rose
// by one when /access-unavailable gained its /en mirror.
// The one added is /en/auth/login: the English sign-in route the language switcher links to.
// The two added are /seerah and /seerah/[slug] with their English mirrors.
// The two added are the shared section landing, /sections/[group] and its English mirror.
// The one added is /tafsir/[juz]: the 30 juz reading pages.
// The two added are /about/founder and its English mirror, the founder page inside the
// platform section.
// Both route discovery and project-integrity checks import this single source of truth.
// The taxonomy moves consolidate two page entries; the founder pages remain.

// Six admin video pages became panels on /admin/video/studio, so the page count drops by six,
// and /access-unavailable's English mirror adds one back.
// The two added are /admin/video/control-centre, the publish control centre, and /admin/video/requests/[id]: one video's record page, reached from a row rather than from
// the sidebar, so it is a page for the inventory even though it is not a navigation destination.
// public/manus-routes.json is
// generated: run scripts/generate-manus-routes.mjs whenever a page is added, moved or retired,
// then move this number with it. The two are compared against a discovery that counts for
// itself, so a hand-added route shows up as a red gate, not a warning.
export const EXPECTED_PLATFORM_PAGES = 242;
// 95 Next.js route handlers. The three newest are the TikTok trio: the webhook
// receiver the console requires, the connect entry point and the OAuth callback.
// The last four are the video default rows the studio edits:
// /api/admin/video/look-defaults, audio-defaults, publish-defaults and
// automation-defaults, each GET and POST, all guarded by video.manage.
// The newest is /api/admin/secrets/export, the plaintext export of the admin secret store,
// which requires settings.manage and re-authentication before it answers.
// The three added on 2026-12-14 are the control centre's writes: /api/admin/video/switches (flip the
// automation or auto-publish switch), /api/admin/video/slots (edit a publish slot) and
// /api/admin/video/requests/[id]/master (replace a request's file and withdraw its review). All three
// require video.manage with step-up and a written reason.
// The two added on 2026-12-14 are /api/auth/signout and /api/wird/progress: both were Server
// Actions, and a Server Action on a prerendered page is a POST the asset layer answers 405,
// so signing out and saving wird progress were dead on every asset-served route.
export const EXPECTED_PLATFORM_APIS = 103;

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
