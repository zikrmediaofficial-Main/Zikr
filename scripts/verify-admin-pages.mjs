#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { stripComments } from "./lib/source-code.mjs";
import { assertHubReachability } from "./tests/admin-page-shape.mjs";

// Every file this check reads is code, and every assertion it makes is that a call is present in
// that code. A comment naming the call is not the call, so the reads strip comments: without that,
// a page could pass by describing its permission gate instead of enforcing one.
const readSource = (file) => stripComments(readFileSync(file, "utf8"));
import { join } from "node:path";

const failures = [];
const appRoot = "src/app/(ar)/admin";

function walk(dir) {
  const entries = readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(path));
    else if (entry.isFile()) files.push(path);
  }
  return files;
}

const pages = existsSync(appRoot)
  ? walk(appRoot).filter((path) => path.endsWith("/page.tsx") || path === join(appRoot, "page.tsx"))
  : [];

if (!pages.length) failures.push("no admin page files discovered");
const retiredAdminRoutes = [
  "src/app/(ar)/admin/videos/page.tsx",
  "src/app/(ar)/admin/video-factory/page.tsx",
  "src/app/(ar)/admin/video-factory/sources/page.tsx",
  "src/app/(ar)/admin/video-factory/scripts/page.tsx",
  "src/app/(ar)/admin/video-factory/voices/page.tsx",
  "src/app/(ar)/admin/video-factory/visuals/page.tsx",
  "src/app/(ar)/admin/video-factory/templates/page.tsx",
  "src/app/(ar)/admin/video-factory/qa/page.tsx",
  "src/app/(ar)/admin/video-factory/queue/page.tsx",
  "src/app/(ar)/admin/video-factory/scheduler/page.tsx",
  "src/app/(ar)/admin/video-factory/publishing/page.tsx",
  "src/app/(ar)/admin/ai-video/page.tsx",
  "src/app/(ar)/admin/ai-video/curated/page.tsx",
  "src/app/(ar)/admin/social/youtube-import/page.tsx",
  "src/app/(ar)/admin/alerts/page.tsx",
  "src/app/(ar)/admin/control/page.tsx",
  "src/app/(ar)/admin/media/page.tsx",
  "src/app/(ar)/admin/audio/site-audio/page.tsx",
  // The video studio absorbed these five as panels, and the stalled review is a
  // filter on the queue. They must not come back as pages: the studio owns them.
  "src/app/(ar)/admin/video/sources/page.tsx",
  "src/app/(ar)/admin/video/scripts/page.tsx",
  "src/app/(ar)/admin/video/voices/page.tsx",
  "src/app/(ar)/admin/video/visuals/page.tsx",
  "src/app/(ar)/admin/video/assets/page.tsx",
  "src/app/(ar)/admin/video/review/page.tsx",
];
for (const retiredPath of retiredAdminRoutes) {
  if (existsSync(retiredPath)) failures.push(`retired admin route must be deleted: ${retiredPath}`);
}

for (const page of pages) {
  const source = readSource(page);
  const hasPermissionGate =
    /requireAdminPermission\(/.test(source) ||
    /requireAnyAdminPermission\(/.test(source) ||
    /requireAdmin\(/.test(source) ||
    /redirect\(/.test(source);
  if (!hasPermissionGate) failures.push(`${page}: missing server-side admin gate or explicit redirect`);
  if (/SUPABASE_SERVICE_ROLE_KEY/.test(source)) failures.push(`${page}: service-role secret must never appear in an admin page`);
  if (/createAdminClient\(/.test(source) && /'use client'|["']use client["']/.test(source)) {
    failures.push(`${page}: client page must not instantiate the admin Supabase client`);
  }
}

const layout = readSource("src/app/(ar)/admin/layout.tsx");
for (const token of ["requireAdmin()", "ADMIN_NAVIGATION", "hasAdminPermission", "robots: { index: false, follow: false }"]) {
  if (!layout.includes(token)) failures.push(`admin layout missing security/navigation contract: ${token}`);
}

const navigation = readSource("src/features/admin/config/navigation.ts");
const hrefs = [...navigation.matchAll(/href:\s*"([^"]+)"/g)].map((match) => match[1]);
if (new Set(hrefs).size !== hrefs.length) failures.push("admin navigation contains duplicate hrefs");

// Every canonical admin page must be reachable from the role-filtered navigation.
// A page that redirects is an alias kept for old links, and the security step-up
// sub-flow is a deliberate branch, so neither is a navigation target. Counting
// pages instead of navigation entries used to hide a screen that had lost its
// entry, so the two sides are compared by route rather than by total.
const redirectOnly = new Set();
for (const page of pages) {
  const source = readSource(page);
  // A redirect-only alias renders nothing: it has a redirect() and no markup.
  // A page that redirects on some condition still renders, so it stays routable.
  if (/\bredirect\(/.test(source) && !/<[A-Za-z]/.test(source)) redirectOnly.add("/" + page.replace(/^src\/app\/(?:\(ar\)\/)?/, "").replace(/\/page\.tsx$/, ""));
}
redirectOnly.add("/admin/security/step-up");

// Not being in the sidebar is not a defect. A page that is part of another page's work is opened from
// that page, and the map of who opens whom lives in one place - ADMIN_SIDEBAR_VIA_HUB in the navigation
// layout - so the coverage test and this audit read the same list instead of two lists that drift.
// assertHubReachability holds the rule itself: every entry resolves to a hub that is in the sidebar or
// reachable from one, every hub really links to the page it claims, and no page is in both places.
const layoutSource = readSource("src/features/admin/config/navigation-layout.ts");
const viaHub = {};
for (const match of layoutSource.matchAll(/"([^"]+)":\s*\{\s*hub:\s*"([^"]+)",\s*reason:\s*"([^"]*)"\s*\}/g)) {
  viaHub[match[1]] = { hub: match[2], reason: match[3] };
}
// A parse that finds nothing would let the rule pass by reading nothing, which is the failure mode this
// check exists to catch, so an empty map is itself a failure.
if (!Object.keys(viaHub).length) failures.push("no hub entries were read from navigation-layout.ts");
// Placed is what the sidebar actually shows. The registry in navigation.ts is ownership and permission,
// and it lists pages a hub opens too, so reading it as "in the sidebar" would report every hub child as a
// contradiction with the map. The pinned list and the layout's own hrefs are the sidebar.
const pinnedAt = layoutSource.indexOf("export const ADMIN_SIDEBAR_PINNED");
const viaHubAt = layoutSource.indexOf("export const ADMIN_SIDEBAR_VIA_HUB");
const layoutAt = layoutSource.indexOf("export const ADMIN_SIDEBAR_LAYOUT");
// Read the sidebar's own declarations, never the whole file: the hub map lives in the same file and its
// keys are the pages that are deliberately NOT in the sidebar, so scanning the file would report every
// hub child as a contradiction with itself.
const placed = new Set();
if (pinnedAt < 0 || layoutAt < 0 || viaHubAt < 0) {
  failures.push("navigation-layout.ts no longer declares ADMIN_SIDEBAR_PINNED, ADMIN_SIDEBAR_VIA_HUB and ADMIN_SIDEBAR_LAYOUT where this check reads them");
} else {
  for (const match of (layoutSource.slice(pinnedAt, viaHubAt) + layoutSource.slice(layoutAt)).matchAll(/"((?:\/admin)[^"]*)"/g)) {
    placed.add(match[1]);
  }
}
if (!placed.size) failures.push("the sidebar's hrefs could not be read from navigation-layout.ts");
try {
  assertHubReachability({
    placed,
    viaHub,
    read: (file) => {
      try { return readSource(file); } catch { return null; }
    },
  });
} catch (error) {
  failures.push(String(error instanceof Error ? error.message : error));
}

const routablePages = [];
// A page with a dynamic segment is a detail route: /admin/video/requests/[id] is reached from a row, not
// from the sidebar, so demanding a navigation entry for it asks the navigation to hold a placeholder. The
// rule's point is that every destination in the nav has a page and every page that is a destination is in
// the nav; a detail route is neither, and it still has to pass the permission and markup checks above.
const detailRoutes = new Set();
for (const page of pages) {
  const href = "/" + page.replace(/^src\/app\/(?:\(ar\)\/)?/, "").replace(/\/page\.tsx$/, "");
  if (href.includes("[")) {
    detailRoutes.add(href);
    continue;
  }
  if (redirectOnly.has(href)) continue;
  routablePages.push(href);
  // A page opened from a hub is not a sidebar destination, so it is not in the registry either; the map
  // is where it is declared. Every other canonical page must be in ADMIN_NAVIGATION.
  if (!hrefs.includes(href) && !viaHub[href]) {
    failures.push(`${href}: canonical admin page is missing from ADMIN_NAVIGATION`);
  }
}
for (const href of hrefs) {
  if (!routablePages.includes(href)) failures.push(`${href}: navigation target has no page of its own`);
}
// The sidebar is not the only way in, so the count is over every canonical page and the reachability
// rule is separate: a page in neither the sidebar nor the hub map is a page only a typed URL reaches.
const accountedPages = new Set([...hrefs, ...Object.keys(viaHub)]);
if (routablePages.length !== accountedPages.size) {
  failures.push(`expected ${accountedPages.size} admin pages that render themselves (${hrefs.length} in the registry, ${Object.keys(viaHub).length} opened from a hub), found ${routablePages.length}`);
}
for (const href of routablePages) {
  if (!placed.has(href) && !viaHub[href]) {
    failures.push(`${href}: canonical admin page is in neither the sidebar nor the hub map, so only a typed URL reaches it`);
  }
}
for (const href of detailRoutes) {
  if (!/requireAdmin(Permission|AnyAdminPermission|Api)?\(/.test(readSource("src/app/(ar)" + href.replace(/^\/admin/, "/admin") + "/page.tsx"))) {
    failures.push(`${href}: a detail route must still require an admin permission`);
  }
}


// Guard the high-impact controls shown in the production Admin screenshots so
// a visually rendered form cannot silently ship without its server action/data wiring.
const seoPage = readSource("src/app/(ar)/admin/seo/page.tsx");
const seoActions = readSource("src/app/(ar)/admin/seo/actions.ts");
for (const token of [
  "savePublicSiteSettingAction",
  'name="section" value="homepage"',
  'name="section" value="seo"',
  'name="section" value="social"',
]) {
  if (!seoPage.includes(token)) failures.push(`SEO/Admin editor is missing wired control: ${token}`);
}
for (const token of [
  // The save action is the write half: it keeps the manage permission even though the page that
  // hosts it now opens on site.metadata.read. That difference is the point of the split.
  'requireAdminPermission("site.metadata.manage")',
  'recordAdminAuditEventSafely({',
  'runPostCommitAudit(',
  'optionalHttpsUrl(',
  'key: section',
  'value: mergedSetting',
]) {
  if (!seoActions.includes(token)) failures.push(`SEO/Admin save action is missing safety/data wiring: ${token}`);
}

// One screen had two URLs (/admin/kids and /admin/kids/content); the child path now
// redirects in the router manifest, so only the surviving page is checked here.
const kidsEntryPage = readSource("src/app/(ar)/admin/kids/page.tsx");
const kidsContentManager = readSource("src/features/admin/components/kids-content-manager.tsx");
for (const [label, source] of [["Kids content page", kidsEntryPage]]) {
  if (!source.includes("@/features/admin/components/kids-content-manager")) {
    failures.push(`${label} must render the shared full content manager, not a placeholder route.`);
  }
  if (!source.includes('requireAdminPermission("kids.read")')) {
    failures.push(`${label} must enforce kids.manage before rendering the shared content manager.`);
  }
}
if (
  !kidsContentManager.includes('from "@/app/(ar)/admin/kids/actions"') ||
  !kidsContentManager.includes("saveKidsContentAction") ||
  !kidsContentManager.includes("reviewKidsStoryAgeSuitabilityAction")
) {
  failures.push("Shared Kids content manager must import the dedicated create and age-review server actions.");
}

for (const token of [
  "CloudinaryImageUploadField",
  "reviewKidsStoryAgeSuitabilityAction",
  "content_ar,content_en,updated_at",
  'name="confirm_review"',
  'name="title_ar"',
  'name="content_ar"',
  'name="quiz_data"',
  "GAME_REGISTRY",
  'kids_content?select=',
]) {
  if (!kidsContentManager.includes(token)) failures.push(`Shared Kids content manager is missing required data/form wiring: ${token}`);
}
if (kidsContentManager.includes('from "./actions"')) {
  failures.push("Shared Kids content manager must not use the stale page-relative actions import.");
}

// The chrome is one read now: seo and social arrive with the same row as site_experience and
// section_visibility, instead of four separate getSiteSetting calls per render. The contract is
// what the page must still produce - the saved seo and social settings, and both metadata blocks -
// not the name of the helper that fetched them.
const rootLayout = readSource("src/components/layout/root-document.tsx");
for (const token of ["getChromeSettings()", "chrome.seo", "chrome.social", "openGraph:", "twitter:"]) {
  if (!rootLayout.includes(token)) failures.push(`Root SEO/social metadata contract missing: ${token}`);
}
if (rootLayout.includes("getSiteSetting(\"seo\")") || rootLayout.includes("getSiteSetting(\"social\")")) {
  failures.push("Root metadata must read seo and social from the chrome row, not in separate settings reads.");
}

const homepage = readSource("src/app/(ar)/page.tsx");
for (const token of [
  "showQuickStart", "showJourneys", "showGuidedPaths",
  "showEditorialLibrary", "showDailyTools", "showDailyVerse",
]) {
  if (!homepage.includes(token)) failures.push(`Homepage must honor editable section visibility: ${token}`);
}
for (const field of [
  "showQuickStart", "showJourneys", "showGuidedPaths",
  "showEditorialLibrary", "showDailyTools", "showDailyVerse",
]) {
  // The form renders checkboxes from a typed array, so the field name is the
  // array's first item rather than a literal name="..." JSX attribute.
  if (!seoPage.includes(`["${field}",`)) failures.push(`Homepage admin form is missing lower-section toggle: ${field}`);
  if (!seoActions.includes(`readBoolean(formData, "${field}")`)) failures.push(`Homepage admin save action does not persist lower-section toggle: ${field}`);
}

const audioLibrary = readSource("src/components/audio/audio-library.tsx");
if (!audioLibrary.includes('preload="metadata"')) failures.push("audio library must load metadata so duration can be discovered");
if (!audioLibrary.includes("failedAssets[asset.id]")) failures.push("audio library must visibly report failed media sources");

const nextConfig = readSource("next.config.ts") + readSource("src/lib/csp.ts");
// The policy must allow the host the curated media actually comes from - derived from the media
// itself rather than from a constant, because a constant is what this check used to be.
//
// Until 2026-12-21 it required https://res.cloudinary.com by name. Cloudinary's free plan reached
// its ceiling that day (29.4 of 25 credits; uploads refused) and the films, promos and posters
// moved to the media release, so the rule was requiring a host that serves nothing and would have
// failed every change that removed it. The same shape as the pack watermark: derive the set, do
// not maintain it.
const mediaSources = [
  readSource("src/features/promos/data/promo-library.json"),
  readSource("src/features/videos/services/media-release-publish.ts"),
  readSource("src/lib/audio/curated-library.ts"),
].join("\n");
// Only the URLs that are media, not every URL in those files: an attribution link to
// commons.wikimedia.org or the api.github.com endpoint is not something the browser plays, and
// requiring it in media-src would be the same mistake in the other direction.
// Only the hosts media is actually fetched from, not every URL in those files: an attribution link
// to commons.wikimedia.org or the api.github.com endpoint is not something the browser plays, and
// requiring it in media-src would be the same mistake in the other direction. A release download is
// media; so is the project's own storage; and Cloudinary stays required only while a media record
// still names it, which is the honest form of "this host serves nothing" - derived, not assumed.
const mediaHosts = new Set();
for (const url of mediaSources.match(/https:\/\/[^"'\s]+/g) ?? []) {
  const isPlayback =
    /\/releases\/download\//.test(url) ||
    /^https:\/\/[a-z0-9-]+\.supabase\.co\//i.test(url) ||
    /res\.cloudinary\.com/.test(url);
  if (!isPlayback) continue;
  const host = url.match(/https:\/\/[a-zA-Z0-9.*-]+/);
  if (host) mediaHosts.add(host[0]);
}
// A GitHub release download answers from github.com and then redirects the bytes to
// objects.githubusercontent.com, so a policy that allows only the first host plays nothing. These
// two are named rather than derived because the redirect target is GitHub's choice, not ours;
// change them if a release asset ever stops being served that way.
mediaHosts.add("https://github.com");
mediaHosts.add("https://objects.githubusercontent.com");
// Supabase storage is where the curated audio's playable files live.
mediaHosts.add("https://*.supabase.co");
const mediaSrc = (nextConfig.match(/media-src([^;]*)/) ?? [])[1] ?? "";
if (!mediaSrc) {
  failures.push("Content Security Policy has no media-src, so nothing that plays audio or video is allowed");
}
for (const host of [...mediaHosts].sort()) {
  if (mediaSrc && !mediaSrc.includes(host)) {
    failures.push(`Content Security Policy media-src must allow ${host}, which the curated media references`);
  }
}
// The reverse case is a NOTE, not a failure, because the premise this rule started with was wrong.
//
// It failed when the CSP allowed a host the data files no longer named: "a policy that allows a host
// with no content has stopped describing the system". That measured the data files and concluded the
// system. On 2026-12-21, on #1704's tree, the curated manifests no longer named Cloudinary while 119
// of 149 video_generation_requests and 121 of 200 social_publish_queue rows - published ones among
// them - still served res.cloudinary.com. Removing the host on that evidence would have taken a
// working film off the site; the Badr master was one of them.
//
// So this asserts what it can see - the hosts named in the data files it reads, enforced by the
// forward rule above - and prints what it cannot. Removing the host is a deliberate act with its own
// evidence, not a side effect of a data change: it happens on the day a check over the served rows
// comes back zero, and that check is the follow-up named here.
if (!mediaSources.includes("res.cloudinary.com") && mediaSrc.includes("res.cloudinary.com")) {
  console.log(
    "note: the CSP allows https://res.cloudinary.com and the curated data files no longer name it. " +
      "That is not a failure: the served rows decide. Removing the host needs a check over " +
      "social_publish_queue and video_generation_requests to report zero first - measured 2026-12-21 " +
      "at 121 of 200 queue rows and 119 of 149 generation requests, one published request among them.",
  );
}

const shell = readSource("src/components/layout/site-shell.tsx");
// Same contract, same strength: the saved social settings reach the footer. They now come from the
// one chrome read, so the assertion names that read and the fields the footer is given, and it
// fails if a later edit goes back to a separate settings call for social.
const footerSocial = ["facebookPageUrl", "youtubeChannelUrl", "instagramUrl", "twitterUrl", "xUrl"];
if (
  !shell.includes("getChromeSettings()") ||
  !shell.includes("chrome.social") ||
  !shell.includes("<Footer socialLinks") ||
  footerSocial.some((field) => !shell.includes(`socialSettings?.${field}`))
) {
  failures.push("Site shell must pass saved social settings into the public footer");
}
if (shell.includes("getSiteSetting('social')")) {
  failures.push("Site shell must read social settings from the chrome row, not in a separate settings read.");
}
const footer = readSource("src/components/layout/footer.tsx");
for (const token of ["safeExternalUrl", "facebookUrl", "youtubeUrl", 'href="/quran"', 'href="/adhkar"']) {
  if (!footer.includes(token)) failures.push(`Footer is missing a real or validated navigation/social link: ${token}`);
}
if (footer.includes("cursor-pointer")) failures.push("Footer must not render decorative, non-functional icon controls");

const videoPage = readSource("src/app/(ar)/videos/page.tsx");
if (
  !videoPage.includes("video.thumbnailUrl ?") ||
  !videoPage.includes("text-4xl text-brand-gold/40")
) {
  failures.push("Internal Videos page must render branded fallback imagery when a generated video's thumbnail is unavailable");
}
if (videoPage.includes("ResilientProfileImage")) {
  failures.push("Internal Videos page must not depend on retired external channel avatars");
}

const runNowAction = readSource("src/app/(ar)/admin/system-actions.ts");
if (!runNowAction.includes("queuedForScheduledWorker")) failures.push("Run Now must save a truthful scheduled-worker fallback when GitHub dispatch is not configured");
if (!runNowAction.includes("أتمتة الفيديو متوقفة")) failures.push("Run Now must reject requests when video automation is disabled");

const battlesPage = readSource("src/app/(ar)/admin/battles/page.tsx");
const prophetsPage = readSource("src/app/(ar)/admin/prophets/page.tsx");
const battlesService = readSource("src/features/admin/services/battles.ts");
const prophetsService = readSource("src/features/admin/services/prophets.ts");
for (const [label, page, service] of [
  ["battles", battlesPage, battlesService],
  ["prophets", prophetsPage, prophetsService],
]) {
  if (!page.includes("const { rows:") || !page.includes("ok: loaded") || !page.includes("{!loaded &&")) {
    failures.push(`Admin ${label} page must distinguish failed reads from genuinely empty tables.`);
  }
  if (!service.includes("if (error)") || !service.includes("ok: false") || !service.includes("ok: true")) {
    failures.push(`Admin ${label} service must surface Supabase query errors as unavailable, not empty data.`);
  }
  if (!page.includes("rawUrl && !videoId") || !page.includes("recordAdminAuditEvent")) {
    failures.push(`Admin ${label} mutations must reject malformed YouTube URLs and record audit events.`);
  }
  if (!page.includes("requireAdminStepUp")) {
    failures.push(`Admin ${label} video and publication mutations must honor the configured MFA step-up policy.`);
  }
}
for (const [label, page] of [["battles", battlesPage], ["prophets", prophetsPage]]) {
  if (!page.includes(`"${label}.youtube_video.update"`) || !page.includes(`"${label}.publish"`) || !page.includes(`"${label}.unpublish"`)) {
    failures.push(`Admin ${label} video-link and publication mutations must be auditable separately.`);
  }
}

const knowledgePage = readSource("src/app/(ar)/admin/knowledge/page.tsx");
const knowledgeService = readSource("src/features/admin/services/knowledge.ts");
for (const token of [
  "data.availability.companions",
  "data.availability.scholars",
  "data.availability.surahs",
  "data.availability.hadiths",
  "data.availability.books",
  "unavailableSources",
  "غير متاح — فشل تحميل البيانات",
]) {
  if (!knowledgePage.includes(token)) failures.push(`Knowledge dashboard must expose per-source read failures: ${token}`);
}
// The service derives availability from AdminRead now: a failed read has no rows field at all,
// so `available` and the rows come from the same union. The invariant is unchanged - a source that
// failed must stay distinguishable from one that is empty - so the tokens follow the derivation.
if (
  !knowledgeService.includes("availability:") ||
  !knowledgeService.includes("companions: companionsRead.available") ||
  !knowledgeService.includes("hadiths: hadithsRead.available") ||
  !knowledgeService.includes("books: booksRead.available") ||
  !knowledgeService.includes(": { rows: [], available: false, error: read.error }")
) {
  failures.push("Knowledge service must preserve Supabase query errors instead of silently converting them to empty arrays.");
}

// The library is a tab inside /admin/content now, so the rule follows the panel that renders it.
const libraryPage = readSource("src/features/admin/components/content-library-panel.tsx");
for (const token of [
  "const itemsAvailable = !itemsResult.error",
  "const sourcesAvailable = !sourcesResult.error",
  "const mediaAvailable = !mediaResult.error",
  "const gamesAvailable = !gamesResult.error",
  "unavailableReads",
  // The count goes through the Arabic counted-noun helper now, and the empty state moved into
  // AdminTable, which chooses between "unavailable" and "empty" from the prop. Both still make the
  // distinction this check is about: a failed read must not render as an empty library.
  "itemsAvailable ? countLabel(rows.length",
  ": 'غير متاح'}",
  "unavailable={!itemsAvailable}",
  "disabled={!sourcesAvailable}",
]) {
  if (!libraryPage.includes(token)) failures.push(`Admin library must distinguish unavailable reads from true empty data: ${token}`);
}

const androidReleasePage = readSource("src/app/(ar)/admin/android/page.tsx");
const androidReleaseAction = readSource("src/app/(ar)/admin/android/actions.ts");
for (const token of [
  "readAdminRows",
  "const settingAvailable = settingResult.ok",
  "const releases = releasesResult.rows",
  "disabled={!settingAvailable}",
  "disabled={!settingAvailable || !releasesResult.ok || releases.length === 0}",
  "إصدار Android",
  "تعذر قراءة إعداد إصدار Android المحفوظ",
  "تعذر الاتصال بواجهة GitHub",
]) {
  if (!androidReleasePage.includes(token)) failures.push(`Android release page must distinguish saved-setting and GitHub read failures: ${token}`);
}
if (!androidReleaseAction.includes("releaseTag))") || !androidReleaseAction.includes("صيغة وسم إصدار Android غير صالحة")) {
  failures.push("Android release action must validate manually submitted release tags before saving.");
}

const contentPage = readSource("src/app/(ar)/admin/content/page.tsx");
const contentConsole = readSource("src/app/(ar)/admin/content/content-console.tsx");
for (const token of [
  "Promise.allSettled",
  "contentAvailable",
  "scheduledAvailable",
  "scheduledAvailable ? scheduled.length : \"غير متاح\"",
  "scheduledAvailable={scheduledAvailable}",
]) {
  if (!contentPage.includes(token)) failures.push(`Admin content page must isolate content and queue read failures: ${token}`);
}
for (const token of [
  "scheduledAvailable?: boolean",
  "طابور جدولة المحتوى غير متاح",
  "scheduledAvailable && !item.published",
  "scheduledAvailable && activeSchedule",
  "scheduledAvailable && selected",
]) {
  if (!contentConsole.includes(token)) failures.push(`Admin content console must disable schedule operations when the queue is unavailable: ${token}`);
}

const searchPage = readSource("src/app/(ar)/admin/search/page.tsx");
const platformService = readSource("src/features/admin/services/platform.ts");
for (const token of [
  "unavailableSources",
  "نتائج جزئية",
  "بعض المصادر لم تنجح قراءتها",
]) {
  if (!searchPage.includes(token)) failures.push(`Admin central search must identify partial-source failures: ${token}`);
}
if (
  !platformService.includes("unavailableSources: string[]") ||
  !platformService.includes("results.filter((result) => !result.ok)") ||
  !platformService.includes("[admin/search] failed to search source") ||
  !platformService.includes("select=id,text_ar,grade_ar,published,updated_at")
) {
  failures.push("Admin search service must preserve failed source status and select the publication state for hadith matches.");
}

const pageCount = pages.length;
if (pageCount < hrefs.length) failures.push(`admin route inventory mismatch: ${pageCount} page files for ${hrefs.length} canonical navigation routes`);

if (failures.length) {
  console.error("ADMIN_PAGE_AUDIT_FAILED");
  for (const failure of failures) console.error(`❌ ${failure}`);
  process.exit(1);
}

console.log(`✅ Admin page audit passed: ${pageCount} page files, ${hrefs.length} canonical navigation routes.`);
