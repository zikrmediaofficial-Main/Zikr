// Deliberately maintained when canonical platform route files are added or retired.
// 246 pages = the Arabic tree plus its generated English mirrors under /en; the count rose
// by one when /access-unavailable gained its /en mirror.
// The one added is /en/auth/login: the English sign-in route the language switcher links to.
// The two added are /seerah and /seerah/[slug] with their English mirrors.
// The two added are the shared section landing, /sections/[group] and its English mirror.
// The one added is /tafsir/[juz]: the 30 juz reading pages.
// The two added are /about/founder and its English mirror, the founder page inside the
// platform section.
// The two added are /layl, the Layl programme page, and its English mirror.
// The two added are /licences, the sources and licences page, and its English mirror.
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
// The two added are /library/shelf/[shelf] and its English mirror: the shelf page a chip
// or an article opens into.
// The newest two are /onboarding and its English mirror, the four-step screen after sign-up.
// The newest two are the video control centre's slot pages and their English mirror.
// The newest two are the English request and recovery pages, so the sign-in surface exists in
// both trees rather than only in Arabic.
// The newest one is /admin/video/library, the page the owner asked for by name: campaigns, generated
// backgrounds and programme episodes with publish, use and next-episode actions.
// The newest one is /admin/video/plates, the studio's catalog of generated backgrounds and templates.
// One more admin page retired in phase four: /admin/omnis/video-pipeline showed what the video studio
// already shows, so it is a rule onto /admin/video and the count drops by one.
// Nine admin pages retired in one move: the aliases that existed only to redirect (/admin/library,
// /admin/editorial, /admin/kids/analytics, /admin/omnis/growth, /admin/audio/adhan and the four
// video aliases) are rules in public/_redirects now. A page whose whole body is a redirect still
// costs a Worker invocation and still counts as a page that renders nothing, so the manifest and
// this count drop by the same nine. The addresses keep working: the rule answers before any page can.
// Seven pages retired in one move: /youtube and /duas with their English mirrors became rules in
// next.config.ts, and the three English lesson pages (/en/lessons, /en/lessons/[track],
// /en/lessons/[track]/[slug]) became rules too, because a page whose whole body is a redirect
// still costs a Worker invocation and is served as static HTML carrying a NEXT_REDIRECT payload.
// A rule answers before any page can, so the manifest and this count drop by the same seven.
// The newest one is /admin/seerah: the seerah page that threads prophets to battles, added with
// the eight-section admin restructure. Two are now redirect-only: /admin/library and /admin/editorial became tabs
// inside /admin/content, so they keep a page that answers with a redirect and stay in the inventory. /en/auth/register: the English sign-up page. /auth/register answered 200 while
// its English address answered 404, so a reader who had chosen English could not create an account
// at all. It joins the hand-written English auth set beside /en/auth/login.
// The newest are the two disconnect confirmation pages: /profile/connections/[provider]/disconnect and
// its English mirror, added on 2026-12-29 so a reader sees what is about to be deleted before it is.
// This branch adds /kids/characters and its English mirror, the public cast page, and retires
// /admin/omnis/video-pipeline with the section move.
//
// 244, and it is the tree's number rather than either side's. 242 was this branch measured before
// /kids/characters landed, 245 was main with the cast page and before the pipeline view was retired,
// and neither describes the merge. The value was counted from src/app after the merge rather than
// picked from the conflict, and public/manus-routes.json was regenerated from the same tree.
// The four added are /qisas, /qisas/[slug] and their English mirrors: the station-based Quranic
// stories section, which serves the corpus entries that had no reader page at all.
// The two newest are /hadith/:book/page/:page and its English mirror: the paginated book pages.
export const EXPECTED_PLATFORM_PAGES = 250;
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
// The newest is /api/quran/reading-progress, the GET/POST/DELETE the Quran catalogue and mushaf
// bookmark now call instead of a Server Action: a page carrying an action cannot be published as
// a static file, and /mushaf and /quran were the only content pages the deploy refused for it.
// The newest three are the video publish-slot APIs the control centre dispatches through.
// The two added on 2026-12-16 are /api/profile/tiktok/connect and /api/profile/tiktok/disconnect,
// the creator's own TikTok link, which needs a route rather than a Server Action for the same reason.
// 109: the promo-render route (which starts a render) and the manual-episode placement route both
// arrived today. The number is the count of handlers the audit must find, so it moves with a route
// rather than being a coincidence.
// The newest is /api/admin/social/queue/[id]/text, the PATCH that corrects a queued film's caption
// in place instead of re-placing the film (which risked a second row for the same video). It is one
// route, not a surface: text is editable on a queued row, facts are not.
// The newest are the three creator publishing routes added with the three-platform card: one connect
// and one disconnect under /api/profile/publish/[provider], and the creator OAuth callback under
// /api/social/publish/[provider]/callback. Each provider shares the handler rather than getting a
// route of its own, so three platforms cost three routes and not nine.
// The newest is /api/admin/video/programme-day: the POST that swaps one of a day's four video types for
// another. It is a route rather than a field on the type route because a swap is a fact about a day, and a
// type's own row must not carry a decision that expires tonight.
export const EXPECTED_PLATFORM_APIS = 115;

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
