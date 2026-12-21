import { readFile, access } from 'node:fs/promises';
import path from 'node:path';
import { stripComments } from './lib/source-code.mjs';

// Source text with its comments removed. This guard matches tokens in code, and a comment naming a
// token is not the token: the ratchet in scripts/tests/source-text-guards-strip-comments.test.mjs
// exists because two guards in this suite were satisfied by prose rather than by code, and it named
// this file next. Every assertion below now reads code.

const root = process.cwd();
const failures = [];
const notes = [];

async function exists(relativePath) {
  try { await access(path.join(root, relativePath)); return true; } catch { return false; }
}
// Source reads strip comments: an assertion that a route is wired or a sitemap entry exists must read
// the code, and a comment naming the route is not the route. Offsets and line numbers are preserved.
async function read(relativePath) { return stripComments(await readFile(path.join(root, relativePath), 'utf8')); }
function unique(values) { return [...new Set(values)]; }
function extractQuoted(text, pattern) {
  const values = [];
  for (const match of text.matchAll(pattern)) if (match[1]) values.push(match[1]);
  return values;
}

const catalog = await read('src/lib/navigation/catalog.ts');
// The sitemap's entries are built in lib/seo/sitemap-entries and served by the route, so this reads
// both: the assertions below are about what the sitemap derives and with which locale, not about which
// file holds the builder. On 19 December the builder moved to give the build-time bake a second caller
// and this check failed on the move rather than on any change in behaviour.
const sitemap = [await read('src/lib/seo/sitemap-entries.ts'), await read('src/app/sitemap.ts')].join('\n');
const rootLayout = await read('src/components/layout/root-document.tsx');
const videosPage = await read('src/app/(ar)/videos/page.tsx');
const audioPage = await read('src/app/(ar)/audio/page.tsx');
const kidsLayout = await read('src/app/(ar)/kids/layout.tsx');
const kidsDetailLayout = await read('src/app/(ar)/kids/[slug]/layout.tsx');
const kidsContentService = await read('src/features/kids/services/kids-content.ts');
const kidsContentData = await read('src/features/kids/data/content.ts');
const searchService = await read('src/features/search/services/search.ts');
const mobileNavigation = await read('src/components/layout/mobile-nav.tsx');
// The normalized index lives in the v2 migration; the current definition of search_public_content
// (SECURITY INVOKER, approved/non-personal stories only) lives in the latest migration that redefines it.
const searchMigration = [
  await read('supabase/migrations/20261030043335_arabic_full_text_search_v2.sql'),
  await read('supabase/migrations/20261030090000_article_tags_and_english_search.sql'),
].join('\n');
const site = await read('src/lib/site.ts');
const catalogHrefs = extractQuoted(catalog, /href:\s*['"]([^'"]+)['"]/g);
if (sitemap.includes('"/videos"') && sitemap.includes('NON_INDEXABLE_PATHS')) {
  const blockedSection = sitemap.match(/const NON_INDEXABLE_PATHS[\s\S]*?;/)?.[0] ?? '';
  if (blockedSection.includes('"/videos"')) {
    failures.push('Public /videos hub must remain indexable and must not be excluded from sitemap generation.');
  }
}
if (!videosPage.includes('path: "/videos"') || videosPage.includes("noindex: true")) {
  failures.push('Public /videos hub metadata is not indexable as expected.');
}
if (!site.includes('path: "/library"') || !site.includes('path: "/audio"')) {
  failures.push('Public library/audio hubs must be registered in the site route catalog.');
}
if (!sitemap.includes('siteConfigRoutes().map')) {
  failures.push('Sitemap must derive public static routes from the canonical site route catalog.');
}
if (rootLayout.includes('alternates: { canonical: "/" }')) {
  failures.push('Root layout must not publish a homepage canonical inherited by unrelated child routes.');
}
if (/openGraph:\s*\{[^}]*url:\s*siteConfig\.url/.test(rootLayout)) {
  failures.push('Root layout must not publish a homepage og:url inherited by unrelated child routes.');
}
if (!sitemap.includes('getKidsContent("ar")')) {
  failures.push('Sitemap Kids entries must use a stable Arabic locale, not the requesting visitor locale.');
}
if (!audioPage.includes("path: '/audio'")) {
  failures.push('Audio hub must expose page-level canonical metadata.');
}
// THE LAYOUT'S READ IS PINNED BY PROPERTY, NOT BY NAME, 2026-12-22.
//
// This clause used to require the literal `getKidsContentBySlug(slug, "ar"` inside the Arabic kids
// detail layout. The kids lane moved that call one level down into a per-request memoized wrapper
// (getKidsDetailContent in the kids content service) so metadata and the page body share one read
// instead of issuing two - a correct change that the literal could only read as a regression. It is
// the fourth check today to fail on a rename rather than on a change in behaviour, so the rule is
// written down here: an assertion is legitimate when it fails on a behaviour change and passes when
// only a name changes.
//
// What is asserted now, in the same shape as the kids lane's own test:
//   - the layout imports exactly one name from the kids content service, so metadata and the body
//     cannot quietly become two reads again;
//   - that name is the visibility-aware resolver: either it IS getKidsContentBySlug and the layout
//     calls it with a locale, or it resolves to getKidsContentBySlug inside the service;
//   - the two data clauses below are unchanged, because they pin the column mapping itself.
const kidsDetailImport = kidsDetailLayout.match(
  /import\s*\{([^}]*)\}\s*from\s*["']@\/features\/kids\/services\/kids-content["']/,
);
const kidsDetailReads = (kidsDetailImport?.[1] ?? '')
  .split(',')
  .map((name) => name.trim())
  .filter(Boolean);
const kidsDetailResolver = kidsDetailReads.length === 1 ? kidsDetailReads[0] : '';
const resolverIsVisibilityAware = (() => {
  if (!kidsDetailResolver) return false;
  if (kidsDetailResolver === 'getKidsContentBySlug') {
    // The older shape: the layout calls the visibility-aware resolver itself, with a locale.
    return new RegExp(`getKidsContentBySlug\\(\\s*slug\\s*,\\s*["']ar["']`).test(kidsDetailLayout);
  }
  // The wrapper shape: the imported name resolves to getKidsContentBySlug with the locale it was
  // given, inside the service. A wrapper that does anything else is not the visibility-aware read.
  return new RegExp(
    `export const ${kidsDetailResolver} = cache\\([\\s\\S]{0,400}?getKidsContentBySlug\\(\\s*slug\\s*,\\s*locale`,
  ).test(kidsContentService);
})();
if (!resolverIsVisibilityAware ||
    !kidsContentService.includes('published=eq.true&is_active=eq.true') ||
    !kidsContentData.includes('content_ar: row.content_ar ?? row.summary_ar')) {
  failures.push('Kids detail metadata must use the visibility-aware Kids resolver and map the live kids_content.summary_ar column.');
}
if (!searchService.includes('/rest/v1/rpc/search_public_content') || !searchService.includes('searchIndexedContent')) {
  failures.push('Public search must call the normalized Supabase full-text search RPC before any bounded fallback.');
}
if (!searchMigration.includes('searchable_normalized') || !searchMigration.includes('private.normalize_arabic_search_text') || !searchMigration.includes('SECURITY INVOKER')) {
  failures.push('Arabic search migration is missing its normalized GIN index or invoker-security contract.');
}
if (!searchMigration.includes('st.user_id IS NULL') || !searchMigration.includes('st.is_approved IS TRUE')) {
  failures.push('Public search must exclude personal or unapproved story records.');
}
if (!mobileNavigation.includes('mobile-platform-menu-search') || !mobileNavigation.includes('aria-controls="mobile-navigation-dialog"') || !mobileNavigation.includes('event.key !== "Tab"')) {
  failures.push('Mobile navigation menu must provide searchable destinations and keyboard focus containment.');
}
if (!kidsLayout.includes('path: "/kids"')) {
  failures.push('Kids hub must expose a route-level canonical metadata contract.');
}
if (!sitemap.includes('getPublicContentLibrary(1000)') ||
    !sitemap.includes('getArticles(undefined, 1000, "ar")') ||
    !sitemap.includes('getDuas(undefined, 1000, "ar")') ||
    !sitemap.includes('getHadithBooks("ar")') ||
    !sitemap.includes('getStories(1000)')) {
  failures.push('Sitemap must evaluate the full bounded published catalogue with a deterministic Arabic locale for articles, duas, hadith books, stories, and public library content.');
}
const duplicateCatalogHrefs = catalogHrefs.filter((href, index) => catalogHrefs.indexOf(href) !== index);
if (duplicateCatalogHrefs.length) failures.push(`تكرار روابط في كتالوج الأقسام: ${unique(duplicateCatalogHrefs).join(', ')}`);

for (const href of unique(catalogHrefs)) {
  const clean = href.split('#')[0].split('?')[0].replace(/^\//, '');
  if (!clean || clean.includes('[') || clean.includes(']')) continue;
  // A catalogue route does not always live under (ar): the feed is its own document root in
  // the (feed) group, because a full-screen surface must not inherit the site shell. Look in
  // the groups a public page can be rendered from before calling it a section without a page.
  const candidates = [
    path.join('src', 'app', '(ar)', clean, 'page.tsx'),
    path.join('src', 'app', '(feed)', clean, 'page.tsx'),
    path.join('src', 'app', clean, 'page.tsx'),
  ];
  let found = false;
  for (const pageFile of candidates) {
    if (await exists(pageFile)) { found = true; break; }
  }
  if (!found) failures.push(`قسم بلا صفحة: ${href}`);
}

const service = await read('src/features/articles/services/articles.ts');
if (!service.includes('extended-editorial')) failures.push('خدمة المقالات لا تستورد حزمة المحتوى التحريري الموسعة.');

const extended = await read('src/features/articles/data/extended-editorial.ts');
const ids = [...extended.matchAll(/makeArticle\(\{\s*id:\s*['"]([^'"]+)['"]/g)].map(match => match[1]);
const slugs = extractQuoted(extended, /slug:\s*['"]([^'"]+)['"]/g);
const duplicateIds = ids.filter((value,index)=>ids.indexOf(value)!==index);
const duplicateSlugs = slugs.filter((value,index)=>slugs.indexOf(value)!==index);
if (duplicateIds.length) failures.push(`تكرار معرفات المقالات: ${unique(duplicateIds).join(', ')}`);
if (duplicateSlugs.length) failures.push(`تكرار slugs المقالات: ${unique(duplicateSlugs).join(', ')}`);
if (unique(slugs).length < 12) failures.push('حزمة المحتوى التحريري الموسعة يجب أن تحتوي على 12 مقالًا على الأقل.');

const home = await read('src/app/(ar)/page.tsx');
const homeInteractive = await read('src/features/home/components/home-interactive.tsx');
const prayerPage = await read('src/features/prayer/components/prayer-times-page.tsx');
const prayerLocationRoute = await read('src/app/api/prayer-location/route.ts');
const prayerLocationMigration = await read('supabase/migrations/20261114040000_save_default_prayer_location_atomically.sql');

if (
  !prayerLocationRoute.includes('rpc("save_default_prayer_location"') ||
  !prayerLocationRoute.includes('p_city: city') ||
  !prayerLocationRoute.includes('p_latitude: latitude') ||
  !prayerLocationRoute.includes('p_longitude: longitude')
) {
  failures.push('Prayer location API must persist the selected location through the atomic per-user default-location RPC.');
}
if (!prayerLocationRoute.includes('eq("is_default", true)')) failures.push('Prayer location API does not read the user default location.');
if (
  !prayerLocationMigration.includes('SECURITY INVOKER') ||
  !prayerLocationMigration.includes('pg_advisory_xact_lock') ||
  !prayerLocationMigration.includes('GRANT EXECUTE ON FUNCTION public.save_default_prayer_location')
) {
  failures.push('Prayer location default updates must be serialized, transactionally atomic, and executable only by authenticated users.');
}
if (!homeInteractive.includes('getSavedPrayerLocation')) failures.push('Home prayer panel does not restore the saved user location first.');
if (!homeInteractive.includes('if (!found && !disposed) chooseCurrentLocation()')) failures.push('Home prayer panel no longer protects the saved-location-first flow.');
if (!prayerPage.includes('getSavedPrayerLocation')) failures.push('Prayer page does not restore the saved user location first.');
if (!prayerPage.includes('return;\n      }\n\n      if (!disposed)')) failures.push('Prayer page may fall back to device location after a saved-location lookup.');
if (!home.includes('DEFAULT_CITY')) notes.push('Home keeps no hard-coded default city; first-time location is requested only after no saved location is found.');

const audioLibrary = await read('src/components/audio/audio-library.tsx');
if (!audioPage.includes('AudioLibrary')) failures.push('صفحة الصوت لا تستخدم المكتبة الموحدة.');
if (!audioLibrary.includes('/api/site-audio')) failures.push('مكتبة الصوت لا تستخدم API الصوت الموحد.');

const migration = await read('supabase/migrations/20261002042321_expand_audio_kinds_and_repair_duplicate_kids_index.sql');
for (const kind of ['adhan','salawat','dhikr']) {
  if (!migration.includes(`'${kind}'`)) failures.push(`نوع الصوت ${kind} غير موجود في migration.`);
}

const audioAssets = ['public/audio/adhan.m4a','public/audio/salawat.m4a'];
for (const asset of audioAssets) if (!(await exists(asset))) failures.push(`ملف صوت محلي ناقص: ${asset}`);

for (const navFile of ['src/components/layout/navbar.tsx','src/components/layout/mobile-nav.tsx','src/components/layout/footer.tsx']) {
  if (!(await exists(navFile))) { notes.push(`ملف تنقل غير موجود: ${navFile}`); continue; }
  const text = await read(navFile);
  const hrefs = extractQuoted(text, /href:\s*["']([^"']+)["']/g);
  const dupes = hrefs.filter((href,index)=>hrefs.indexOf(href)!==index);
  if (dupes.length) failures.push(`${navFile}: duplicate navigation hrefs: ${unique(dupes).join(', ')}`);
}

console.log(`Information architecture check: ${unique(catalogHrefs).length} unique catalog links, ${unique(slugs).length} extended editorial slugs, durable prayer-location flow verified.`);
for (const note of notes) console.log(`NOTE: ${note}`);
if (failures.length) {
  console.error(`FAIL: ${failures.length} issue(s)`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log('PASS: catalog routes, article expansion, audio integration and migration contract are aligned.');
