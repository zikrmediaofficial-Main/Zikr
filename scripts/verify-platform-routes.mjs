import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { EXPECTED_PLATFORM_APIS, EXPECTED_PLATFORM_PAGES, isPlatformRouteInventoryValid } from './platform-route-baseline.mjs';

const root = process.cwd();

// /youtube and /duas used to be pages here. They are answered at the edge now
// (public/_redirects) because a page that redirects and is prerendered is not a redirect: it is
// served as a file with the status of whatever threw, which on 19 December 2026 was 200 with an
// error document. The assertion moves with the redirect rather than being dropped: these four
// rules must exist in the file the edge reads.
const requiredRedirects = [
  '/youtube /videos 307',
  '/en/youtube /en/videos 307',
  '/duas /dua 307',
  '/en/duas /en/dua 307',
];

const requiredRoutes = [
  'src/app/(ar)/page.tsx',
  'src/app/(ar)/quran/page.tsx',
  'src/app/(ar)/quran/[surah]/[ayah]/page.tsx',
  'src/app/(ar)/hadith/page.tsx',
  'src/app/(ar)/hadith/[book]/page.tsx',
  'src/app/(ar)/hadith/[book]/[id]/page.tsx',
  'src/app/(ar)/stories/page.tsx',
  'src/app/(ar)/stories/[slug]/page.tsx',
  'src/app/(ar)/prophets/page.tsx',
  'src/app/(ar)/prophets/[slug]/page.tsx',
  'src/app/(ar)/scholars/page.tsx',
  'src/app/(ar)/scholars/[slug]/page.tsx',
  'src/app/(ar)/library/page.tsx',
  'src/app/(ar)/library/[slug]/page.tsx',
  'src/app/(ar)/library/knowledge/page.tsx',
  'src/app/(ar)/library/knowledge/[slug]/page.tsx',
  'src/app/(ar)/videos/page.tsx',
  'src/app/(ar)/videos/[slug]/page.tsx',
  'src/app/(ar)/adhkar/page.tsx',
  'src/app/(ar)/dua/page.tsx',
  'src/app/(ar)/dua/[slug]/page.tsx',
  'src/app/(ar)/prayer-times/page.tsx',
  'src/app/(ar)/kids/page.tsx',
  'src/app/(ar)/kids/[slug]/page.tsx',
  'src/app/(ar)/kids/videos/page.tsx',
  'src/app/(ar)/kids/videos/[slug]/page.tsx',
  'src/app/(ar)/kids/puzzle/page.tsx',
  'src/app/(ar)/wird/memorization/page.tsx',
  'src/app/(ar)/wird/plan/page.tsx',
  'src/app/(ar)/spiritual-ai/page.tsx',
  'src/app/(ar)/favorites/page.tsx',
  'src/app/(ar)/profile/page.tsx',
  'src/app/(ar)/search/page.tsx',
  'src/app/(ar)/auth/login/page.tsx',
  'src/app/(ar)/auth/register/page.tsx',
  'src/app/(ar)/auth/forgot/page.tsx',
  'src/app/(ar)/auth/reset/page.tsx',
  'src/app/(ar)/auth/callback/route.ts',
  'src/app/api/download/android/aab/route.ts',
  'src/app/api/admin/video/templates/route.ts',
  'src/app/api/admin/video-clips/route.ts',
  'src/app/api/admin/videos/[id]/project-copy/route.ts',
  'src/app/api/kids/videos/route.ts',
  'src/app/(ar)/admin/page.tsx',
  'src/app/(ar)/admin/video/clips/page.tsx',
  'src/app/(ar)/admin/analytics/page.tsx',
  'src/app/(ar)/admin/battles/page.tsx',
  'src/app/(ar)/admin/content/page.tsx',
  'src/app/(ar)/admin/kids/page.tsx',
  'src/app/(ar)/admin/prophets/page.tsx',
  'src/app/(ar)/admin/sections/page.tsx',
  'src/app/(ar)/admin/users/page.tsx',
  'src/app/(ar)/about/page.tsx',
  'src/app/(ar)/contact/page.tsx',
  'src/app/(ar)/privacy/page.tsx',
  'src/app/(ar)/editorial-policy/page.tsx',
  'src/app/(ar)/terms/page.tsx',
  'src/app/(ar)/faq/page.tsx',
  'src/app/(ar)/platform/page.tsx',
  'src/app/(ar)/settings/page.tsx',
  'src/app/(ar)/qibla/page.tsx',
  'src/app/(ar)/tasbeeh/page.tsx',
  'src/app/(ar)/wird/page.tsx',
  'src/app/(ar)/zakat/page.tsx',
  'src/app/(ar)/radio/page.tsx',
  'src/app/(ar)/reciters/page.tsx',
  'src/app/(ar)/reciters/[slug]/page.tsx',
  'src/app/(ar)/tafsir/page.tsx',
  'src/app/(ar)/companions/page.tsx',
  'src/app/(ar)/companions/[slug]/page.tsx',
  'src/app/(ar)/battles/page.tsx',
  'src/app/(ar)/battles/[slug]/page.tsx',
  'src/app/(ar)/battles/conquests/page.tsx',
  'src/app/(ar)/tawasheeh/page.tsx',
  'src/app/(ar)/tawasheeh/poetry/page.tsx',
  'src/app/(ar)/competitions/page.tsx',
  'src/app/sitemap.ts',
  'src/app/robots.ts',
  'src/app/manifest.ts',
  'public/sw.js',
  'public/offline.html',
  'public/icons/icon-192.svg',
  'public/icons/icon-512.svg',
];

const failures = [];
const warnings = [];

for (const route of requiredRoutes) {
  if (!existsSync(join(root, route))) {
    failures.push(`Missing required platform route or asset: ${route}`);
  }
}

const edgeRedirects = readFileSync(join(root, 'public/_redirects'), 'utf8');
for (const rule of requiredRedirects) {
  if (!edgeRedirects.split('\n').includes(rule)) {
    failures.push(`public/_redirects must carry the legacy alias: ${rule}`);
  }
}

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name === 'page.tsx' || entry.name === 'route.ts') out.push(full);
  }
  return out;
}

function normalizeRoutePath(file) {
  const relativePath = relative(join(root, 'src', 'app'), file).replaceAll('\\', '/');
  const suffix = relativePath.endsWith('/page.tsx')
    ? relativePath.slice(0, -'/page.tsx'.length)
    : relativePath.slice(0, -'/route.ts'.length);

  const cleaned = suffix
    .split('/')
    .filter(Boolean)
    .filter((segment) => !/^\([^/]+\)$/.test(segment))
    .filter((segment) => segment !== '_private')
    .join('/');

  return '/' + cleaned;
}

const discoveredRoutes = walk(join(root, 'src', 'app'));
const pages = discoveredRoutes.filter((file) => file.endsWith('/page.tsx'));
const apis = discoveredRoutes.filter((file) => file.endsWith('/route.ts'));
const normalized = new Map();

for (const file of discoveredRoutes) {
  const routePath = normalizeRoutePath(file);
  const type = file.endsWith('/page.tsx') ? 'page' : 'api';
  const key = `${type}:${routePath}`;
  const existing = normalized.get(key);
  if (existing) {
    failures.push(
      `Duplicate normalized ${type} route: ${routePath} from ${relative(root, existing)} and ${relative(root, file)}`,
    );
  } else {
    normalized.set(key, file);
  }

  if (routePath === '/') {
    const conflicting = normalized.get(`api:/`);
    if (type === 'page' && conflicting) {
      failures.push('Root path cannot contain both page.tsx and route.ts.');
    }
  }
}

const pagePaths = new Set(pages.map((file) => normalizeRoutePath(file)));
const apiPaths = new Set(apis.map((file) => normalizeRoutePath(file)));

// The public Manus route manifest is consumed by external route smoke tests.
// Keep it identical to the actual Next.js page inventory, including dynamic
// parameters and active canonical routes. Retired admin aliases are not listed.
const manusManifestPath = join(root, "public/manus-routes.json");
if (!existsSync(manusManifestPath)) {
  failures.push("Missing public/manus-routes.json route manifest");
} else {
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(manusManifestPath, "utf8"));
  } catch {
    manifest = null;
  }
  if (!manifest || !Array.isArray(manifest.routes)) {
    failures.push("public/manus-routes.json must contain a routes array");
  } else {
    const manifestPaths = manifest.routes.map((route) =>
      typeof route?.path === "string" ? route.path : "",
    );
    const uniqueManifestPaths = new Set(manifestPaths);
    if (uniqueManifestPaths.size !== manifestPaths.length) {
      failures.push("public/manus-routes.json contains duplicate route paths");
    }

    const toManifestPath = (path) => path.replace(/\[(.+?)\]/g, ":$1");
    const expectedManifestPaths = new Set([...pagePaths].map(toManifestPath));
    for (const path of expectedManifestPaths) {
      if (!uniqueManifestPaths.has(path)) {
        failures.push("Manus route manifest is missing a discovered page: " + path);
      }
    }
    for (const path of uniqueManifestPaths) {
      if (!expectedManifestPaths.has(path)) {
        failures.push("Manus route manifest contains a page that no longer exists: " + path);
      }
    }
    if (manifestPaths.length !== pages.length) {
      failures.push(
        `Manus route manifest count drift: expected ${pages.length}, found ${manifestPaths.length}.`,
      );
    }
  }
}

for (const path of pagePaths) {
  if (apiPaths.has(path)) {
    failures.push(`A page and API route resolve to the same normalized path: ${path}`);
  }
}

const duplicateRequired = requiredRoutes.filter(
  (route, index) => requiredRoutes.indexOf(route) !== index,
);
if (duplicateRequired.length) {
  failures.push(`Duplicate required-route declarations: ${[...new Set(duplicateRequired)].join(', ')}`);
}

if (pages.length < 1) failures.push('No page routes discovered under src/app');
if (apis.length < 1) failures.push('No API routes discovered under src/app');

// Shared route inventory baseline is also consumed by project-integrity checks.
if (!isPlatformRouteInventoryValid(pages.length, apis.length)) {
  failures.push(
    `Route inventory drift: expected ${EXPECTED_PLATFORM_PAGES} pages and ${EXPECTED_PLATFORM_APIS} API routes; discovered ${pages.length} pages and ${apis.length} API routes.`,
  );
}

if (failures.length) {
  for (const failure of failures) console.error(`❌ ${failure}`);
  process.exit(1);
}

for (const warning of warnings) console.warn(`⚠️ ${warning}`);
console.log(`✅ Verified ${requiredRoutes.length} required assets plus ${pages.length} page routes and ${apis.length} API routes`);
