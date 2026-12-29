import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { EXPECTED_PLATFORM_APIS, EXPECTED_PLATFORM_PAGES, isPlatformRouteInventoryValid } from './platform-route-baseline.mjs';

const root = process.cwd();
const failures = [];
const warnings = [];

function read(path) {
  try {
    return readFileSync(join(root, path), 'utf8');
  } catch {
    failures.push(`Cannot read required file: ${path}`);
    return '';
  }
}

function requireFile(path) {
  if (!existsSync(join(root, path))) failures.push(`Missing required file: ${path}`);
}

function requireText(path, tokens) {
  const content = read(path);
  for (const token of tokens) {
    if (!content.includes(token)) failures.push(`${path} is missing required token: ${token}`);
  }
}

const requiredFiles = [
  'package.json',
  'pnpm-lock.yaml',
  'next.config.ts',
  'src/proxy.ts',
  'src/app/(ar)/layout.tsx',
  'public/manifest.webmanifest',
  'public/sw.js',
  'public/offline.html',
  'public/offline-content/v1/manifest.json',
  'src/lib/offline-db.ts',
  'src/lib/offline-pack.ts',
  'src/lib/offline-settings.ts',
  'src/features/offline/hooks/use-offline-status.ts',
  'src/features/offline/hooks/use-offline-data.ts',
  'src/components/layout/service-worker-register.tsx',
  'src/components/layout/offline-navigation-guard.tsx',
  'src/components/layout/native-capacitor-bridge.tsx',
  'src/app/(ar)/settings/page.tsx',
  'src/lib/types/supabase.ts',
  'scripts/verify-platform-routes.mjs',
  'scripts/verify-mobile-readiness.mjs',
  'scripts/verify-offline-content.mjs',
  'android/app/src/main/AndroidManifest.xml',
  'ios/App/App/Info.plist',
  'capacitor.config.json',
  '.release-tag',
];
for (const file of requiredFiles) requireFile(file);
if (existsSync(join(root, 'proxy.ts'))) {
  failures.push('Legacy root proxy.ts must not exist; Next.js App Router is rooted under src and uses src/proxy.ts.');
}

// Application-facing type contracts used by finalization-critical paths.
requireText('src/lib/types/supabase.ts', [
  'favorite_item_type: "quran" | "hadith" | "story" | "scholar" | "dua"',
  'surah_number: number',
  'memorized_ayahs: number',
  'last_reviewed_at: string | null',
  'notifications:',
  'metadata: Json | null',
  'read: boolean',
]);

const requiredServerOnlyServices = [
  'src/features/admin/services/content.ts',
  'src/features/admin/services/analytics.ts',
  'src/features/admin/services/prophets.ts',
  'src/features/admin/services/battles.ts',
  'src/features/favorites/services/favorites.ts',
  'src/features/kids/services/games.ts',
  'src/features/kids/services/kids-content.ts',
  'src/features/media/services/cloudinary.ts',
  'src/features/media/services/media-assets.ts',
  'src/features/memorization/services/progress.ts',
  'src/features/notifications/services/user-notifications.ts',
  'src/features/profile/services/profile.ts',
  'src/features/quran/services/quran-server.ts',
  'src/features/quran/services/reading-progress.ts',
  'src/features/releases/services/github-android-release.ts',
  'src/features/releases/services/github-release-manager.ts',
  'src/features/reminders/services/reminder-preferences.ts',
  'src/features/spiritual-ai/services/ai.ts',
  'src/features/spiritual-ai/services/gemini-client.ts',
  'src/features/spiritual-ai/services/retriever.ts',
  'src/features/wird/services/progress.ts',
  'src/features/site-content/services/site-content.ts',
  'src/features/hadith/services/hadith.ts',
  'src/features/dua/services/dua.ts',
  'src/features/articles/services/articles.ts',
  'src/features/stories/services/stories.ts',
  'src/features/companions/services/companions.ts',
  'src/features/battles/services/battles.ts',
  'src/features/conquests/services/conquests.ts',
  'src/features/videos/services/videos.ts',
  'src/features/prophets/services/prophets.ts',
  'src/features/scholars/services/scholars.ts',
];
for (const file of requiredServerOnlyServices) {
  const source = read(file);
  if (!source.startsWith('import "server-only";') && !source.startsWith("import 'server-only';")) {
    failures.push(file + ' must declare a server-only boundary');
  }
}
const packageJson = JSON.parse(read('package.json') || '{}');
if (packageJson.packageManager !== 'pnpm@9.15.0') failures.push('package.json must pin pnpm@9.15.0');
if (!String(packageJson.engines?.node || '').includes('22')) failures.push('package.json must require Node 22 compatibility');
if (existsSync(join(root, 'package-lock.json'))) failures.push('package-lock.json must not coexist with pnpm-lock.yaml');
if (existsSync(join(root, 'yarn.lock'))) failures.push('yarn.lock must not coexist with pnpm-lock.yaml');
if (!packageJson.scripts?.verify?.includes('offline:check')) failures.push('pnpm verify must include offline:check');
if (!packageJson.scripts?.verify?.includes('project:check')) failures.push('pnpm verify must include project:check');
function discoverPlatformRoutes(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const absolute = join(dir, entry.name);
    if (entry.isDirectory()) discoverPlatformRoutes(absolute, out);
    else if (entry.name === 'page.tsx' || entry.name === 'route.ts') out.push(absolute);
  }
  return out;
}

const platformRouteFiles = discoverPlatformRoutes(join(root, 'src', 'app'));
const platformPageRoutes = platformRouteFiles.filter((file) => file.endsWith('/page.tsx')).length;
const platformApiRoutes = platformRouteFiles.filter((file) => file.endsWith('/route.ts')).length;
// Keep this baseline synchronized with the verified route inventory; update it deliberately when canonical routes are added or retired.
// Shared route inventory baseline keeps route and integrity checks synchronized.
if (!isPlatformRouteInventoryValid(platformPageRoutes, platformApiRoutes)) {
  failures.push('Platform route inventory changed: expected ' + EXPECTED_PLATFORM_PAGES + ' pages + ' + EXPECTED_PLATFORM_APIS + ' APIs, found ' + platformPageRoutes + ' pages + ' + platformApiRoutes + ' APIs.');
}


const packageVersion = String(packageJson.version || '');
const releaseTag = read('.release-tag').trim();
const androidBuild = read('android/app/build.gradle');
const androidVersionNameMatch = androidBuild.match(/versionName\s+"([^"]+)"/);
const androidVersionCodeMatch = androidBuild.match(/versionCode\s+(\d+)/);
const androidApplicationIdMatch = androidBuild.match(/applicationId\s+"([^"]+)"/);
const androidTargetSdkMatch = androidBuild.match(/targetSdkVersion\s+rootProject\.ext\.targetSdkVersion/);
const androidVariables = read('android/variables.gradle');
const androidTargetSdkValueMatch = androidVariables.match(/targetSdkVersion\s*=\s*(\d+)/);

if (!packageVersion || !/^\d+\.\d+\.\d+$/.test(packageVersion)) failures.push('package.json version must be a semantic release version');
if (releaseTag !== `v${packageVersion}`) failures.push(`.release-tag must match package.json version (expected v${packageVersion})`);
if (androidVersionNameMatch?.[1] !== packageVersion) failures.push(`android/app/build.gradle versionName must match package.json (${packageVersion})`);
if (!androidVersionCodeMatch) failures.push('android/app/build.gradle must declare versionCode');
if (androidApplicationIdMatch?.[1] !== 'com.zikr.app') failures.push('android/app/build.gradle applicationId must remain com.zikr.app');
if (!androidTargetSdkMatch || androidTargetSdkValueMatch?.[1] !== '36') failures.push('android/variables.gradle targetSdkVersion must remain 36');

const capacitorConfig = JSON.parse(read('capacitor.config.json') || '{}');
if (capacitorConfig.plugins?.BiometricAuth) failures.push('capacitor.config.json contains an orphan BiometricAuth plugin configuration without a matching installed dependency');

const mobileDependencyManifest = JSON.parse(read('mobile/capacitor-dependencies.json') || '{}');
const expectedMobileDeps = {
  ...Object.fromEntries(Object.entries(packageJson.dependencies || {}).filter(([name]) => name.startsWith('@capacitor/') || name.startsWith('@capawesome/') || name.startsWith('@capgo/'))),
  ...Object.fromEntries(Object.entries(packageJson.devDependencies || {}).filter(([name]) => name === '@capacitor/cli')),
};
const declaredMobileDeps = { ...(mobileDependencyManifest.dependencies || {}), ...(mobileDependencyManifest.devDependencies || {}) };
for (const [name, version] of Object.entries(expectedMobileDeps)) {
  if (declaredMobileDeps[name] !== version) failures.push(`mobile/capacitor-dependencies.json drift: ${name} must be ${version}`);
}
for (const name of Object.keys(declaredMobileDeps)) {
  if (!expectedMobileDeps[name]) failures.push(`mobile/capacitor-dependencies.json contains uninstalled dependency: ${name}`);
}

const offlineManifest = JSON.parse(read('public/offline-content/v1/manifest.json') || '{}');
const expectedDatasets = {
  surahs: 'surahs',
  ayahs: 'ayahs',
  tafsir: 'tafsir',
  hadith_books: 'hadithBooks',
  prophets: 'prophets',
  prophet_sections: 'prophetSections',
  battles: 'battles',
  battle_events: 'battleEvents',
  conquests: 'conquests',
  conquest_events: 'conquestEvents',
  articles: 'articles',
  duas: 'duas',
  kids: 'kids',
  companions: 'companions',
  companion_stories: 'companionStories',
  scholars: 'scholars',
  stories: 'stories',
  article_categories: 'articleCategories',
};
const offlineDbSource = read('src/lib/offline-db.ts');
const offlinePackSource = read('src/lib/offline-pack.ts');
for (const [dataset, store] of Object.entries(expectedDatasets)) {
  if (!offlineManifest.datasets?.[dataset]) failures.push(`Offline manifest missing dataset: ${dataset}`);
  if (!offlinePackSource.includes(`${dataset}: '${store}'`) && !offlinePackSource.includes(`${dataset}: "${store}"`)) failures.push(`Offline pack mapping missing ${dataset} -> ${store}`);
  if (!offlineDbSource.includes(`name: '${store}'`) && !offlineDbSource.includes(`name: "${store}"`)) failures.push(`IndexedDB store missing: ${store}`);
}
// The hadith corpus ships as one file or one file per book, and the manifest is what says which. This
// check used to demand a bare `hadith` entry, so a correct split pack failed the gate with "Offline
// manifest missing dataset: hadith" - the same defect as the readers that named the monolith by hand,
// in the one place that was supposed to be checking the manifest rather than assuming its shape.
const manifestDatasets = offlineManifest.datasets ?? {};
const hadithBookDatasets = Object.keys(manifestDatasets).filter(
  (name) => name.startsWith("hadith_") && name !== "hadith_books",
);
if (manifestDatasets.hadith && hadithBookDatasets.length > 0) {
  failures.push("Offline manifest carries the corpus twice: a bare hadith entry and per-book entries");
}
if (!manifestDatasets.hadith && hadithBookDatasets.length === 0) {
  failures.push("Offline manifest declares no hadith dataset");
}
for (const name of hadithBookDatasets) {
  if (!manifestDatasets[name]) failures.push(`Offline manifest missing dataset: ${name}`);
}
const mapsHadithStore =
  offlinePackSource.includes("hadith: 'hadith'") ||
  offlinePackSource.includes('hadith: "hadith"') ||
  offlinePackSource.includes("HADITH_DATASET_PREFIX");
if (!mapsHadithStore) failures.push("Offline pack mapping missing the hadith store");
if (!offlineDbSource.includes("name: 'hadith'") && !offlineDbSource.includes('name: "hadith"')) {
  failures.push("IndexedDB store missing: hadith");
}

const expandedOfflineStores = {
  tawasheeh: 'tawasheeh',
  quran_reciters: 'quranReciters',
  quran_audio: 'quranAudio',
  kids_games: 'kidsGames',
  kids_game_levels: 'kidsGameLevels',
  dua_categories: 'duaCategories',
};
for (const [dataset, store] of Object.entries(expandedOfflineStores)) {
  if (!offlinePackSource.includes(`${dataset}: "${store}"`)) failures.push(`Offline pack mapping missing ${dataset} -> ${store}`);
  if (!offlineDbSource.includes(`name: '${store}'`)) failures.push(`IndexedDB store missing: ${store}`);
}
if (!Array.isArray(offlineManifest.routes) || offlineManifest.routes.length === 0) failures.push('Offline manifest has no routes');
for (const route of offlineManifest.routes || []) {
  if (typeof route !== 'string' || !route.startsWith('/') || route.startsWith('//')) {
    failures.push(`Invalid offline route: ${route}`);
    continue;
  }
  if (/^\/(api|auth|admin|profile|favorites|settings|account|dashboard)(\/|$)/.test(route)) failures.push('Private route must not be in offline manifest: ' + route);
}

const swSource = read('public/sw.js');
const swCacheVersion = swSource.match(/const CACHE_NAME = "([^"]+)"/)?.[1] ?? '';
if (!/^zikr-v\d+$/.test(swCacheVersion)) failures.push('Service worker must declare a versioned app-shell cache name');
requireText('public/sw.js', [
  `const CACHE_NAME = "${swCacheVersion}"`,
  'APP_SHELL_CACHE_PATTERN = /^zikr-v\\d+$/',
  'APP_SHELL_CACHE_PATTERN.test(cacheName)',
  'CACHE_OFFLINE_ROUTES',
  'OFFLINE_CONTENT_PREFIX',
  '"/settings"',
  '"/account"',
  '"/dashboard"',
]);
const serviceWorker = read('public/sw.js');
if (serviceWorker.includes('cacheName.startsWith(CACHE_PREFIX)')) failures.push('public/sw.js must not delete unrelated zikr caches such as Quran audio');
const offlineAudio = read('src/features/quran/services/offline-audio.ts');
const quranAudioCacheName = offlineAudio.match(/const CACHE_NAME = ["']([^"']+)["']/)?.[1] ?? "";
if (quranAudioCacheName !== "zikr-quran-audio-v1") failures.push('Quran audio must retain its dedicated persistent cache');

const htmlHandlerStart = serviceWorker.indexOf('if (request.headers.get("accept")?.includes("text/html"))');
if (htmlHandlerStart !== -1) {
  const htmlHandlerEnd = serviceWorker.indexOf("\n  event.respondWith(", htmlHandlerStart + 10);
  const htmlHandler = serviceWorker.slice(htmlHandlerStart, htmlHandlerEnd === -1 ? serviceWorker.length : htmlHandlerEnd);
  if (htmlHandler.includes('cache.put(request, response.clone())')) failures.push('public/sw.js must not cache generic HTML responses');
}
const coreMatch = serviceWorker.match(/const CORE_INSTALL_ASSETS = \[([\s\S]*?)\];/);
if (coreMatch?.[1].includes('"/"')) failures.push('public/sw.js must not pre-cache the root HTML route');
if (serviceWorker.includes('const CACHE_NAME = "zikr-v10"')) failures.push('public/sw.js must not retain legacy cache version zikr-v10');

requireText('src/components/layout/offline-navigation-guard.tsx', [
  'navigator.onLine',
  'event.stopImmediatePropagation()',
  'window.location.assign',
]);
requireText('src/lib/offline-pack.ts', [
  'verifyCompletedDatasets',
  'COMPLETION_DB_KEY',
  'requestOfflineRouteCache',
  'routesComplete',
  'fullyComplete',
  'offline-content-version-v7',
  'failedRoutes',
]);
requireText('src/lib/offline-db.ts', [
  'initializing: Promise<void> | null',
  'onversionchange',
  'async count(',
]);
requireText('src/components/layout/service-worker-register.tsx', [
  'navigator.serviceWorker.register(serviceWorkerUrl',
  'getServiceWorkerScriptUrl',
  'PRODUCTION_URL',
  'window.location.origin',
  'hydrateOfflineContent',
]);
requireText('src/lib/ads/runtime-policy.ts', [
  '"/sw.js?native=1"',
  '"/sw.js"',
]);
requireText('public/sw.js', [
  'searchParams.get("native") === "1"',
  'serviceWorkerLocation.origin === "https://zikrmediaofficial.vercel.app"',
]);
requireText('src/components/layout/root-document.tsx', ['OfflineNavigationGuard']);
requireText('public/manifest.webmanifest', ['short_name', 'icons']);

const mobileBridge = read('src/components/layout/native-capacitor-bridge.tsx');
for (const token of [
  'zikrNative',
  'scheduleLocalNotification',
  'cancelLocalNotifications',
  'networkStatusChange',
  'Filesystem',
  'Haptics',
]) {
  if (!mobileBridge.includes(token)) warnings.push(`Native bridge token not found: ${token}`);
}

if (capacitorConfig.appId !== 'com.zikr.app') failures.push('Capacitor appId drift detected');
// The canonical origin is declared once, in src/lib/site.ts, so this check cannot go stale the
// way the literal did: it read zikrmediaofficial.vercel.app long after the site had moved.
const canonicalOrigin = (() => {
  const match = read('src/lib/site.ts').match(/CUSTOM_DOMAIN_URL\s*=\s*"([^"]+)"/);
  return match ? match[1] : null;
})();
if (!canonicalOrigin) failures.push('src/lib/site.ts must declare CUSTOM_DOMAIN_URL');
// The native app ships its own bundle and must not load the website; a server.url
// here is the drift now, not the absence of one.
else if (capacitorConfig.server?.url) failures.push("Capacitor server URL must be absent: the app ships its own bundle in mobile-shell, not the site");

const androidManifest = read('android/app/src/main/AndroidManifest.xml');
for (const token of [
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.ACCESS_FINE_LOCATION',
  'android:supportsRtl="true"',
]) {
  if (!androidManifest.includes(token)) warnings.push(`Android manifest missing: ${token}`);
}

const plist = read('ios/App/App/Info.plist');
for (const token of ['NSCameraUsageDescription', 'NSMicrophoneUsageDescription', 'remote-notification']) {
  if (!plist.includes(token)) warnings.push(`iOS Info.plist missing: ${token}`);
}

const nextConfig = read('next.config.ts');
const siteSource = read('src/lib/site.ts');
if (!nextConfig.includes('NEXT_PUBLIC_SITE_URL')) {
  failures.push('next.config.ts must expose NEXT_PUBLIC_SITE_URL from the canonical production source');
}
if (
  !siteSource.includes('PRODUCTION_URL') ||
  // The canonical origin is configuration now: env-driven, with the live Worker
  // host as the fallback. Pinning the retired Vercel literal here would fail the
  // audit on every deployment that moves.
  !siteSource.includes('process.env.NEXT_PUBLIC_SITE_URL') ||
  !/\|\|\s*\n\s*"https:\/\/[a-z0-9.-]+";/.test(siteSource) ||
  !siteSource.includes('url: PUBLIC_SEO_URL')
) {
  failures.push('src/lib/site.ts must remain the immutable canonical site URL source');
}
if (!nextConfig.includes('https://ep1.adtrafficquality.google')) {
  warnings.push('CSP does not explicitly mention ep1.adtrafficquality.google; verify against current AdSense traffic tooling.');
}

const secretPattern = /(sk-[A-Za-z0-9]{20,}|service[_-]?role[^\n]{0,40}[:=]\s*["'][A-Za-z0-9._-]{20,}["']|-----BEGIN (?:RSA|OPENSSH|EC) PRIVATE KEY-----)/i;
const ignoredDirs = new Set(['node_modules', '.next', '.git', 'android/.gradle', 'ios/App/Pods']);
function walk(dir) {
  let entries = [];
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const entry of entries) {
    const path = join(dir, entry.name);
    const rel = relative(root, path).replaceAll('\\', '/');
    if (ignoredDirs.has(rel) || [...ignoredDirs].some(d => rel.startsWith(`${d}/`))) continue;
    if (entry.isDirectory()) walk(path);
    else if (entry.isFile() && /\.(?:ts|tsx|js|mjs|json|yml|yaml|md|xml|plist|java|swift|properties)$/i.test(entry.name)) {
      try {
        const text = readFileSync(path, 'utf8');
        if (secretPattern.test(text) && !rel.endsWith('.env.example')) failures.push(`Possible secret literal detected in ${rel}`);
      } catch {}
    }
  }
}
walk(root);

if (failures.length) {
  console.error(`❌ Project integrity audit failed with ${failures.length} failure(s):`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}

if (warnings.length) {
  console.warn(`⚠️ Project integrity audit completed with ${warnings.length} warning(s):`);
  for (const warning of warnings) console.warn(`  - ${warning}`);
}

console.log(`✅ Project integrity audit passed (${offlineManifest.routes?.length ?? 0} offline routes, ${Object.keys(offlineManifest.datasets || {}).length} datasets checked)`);
