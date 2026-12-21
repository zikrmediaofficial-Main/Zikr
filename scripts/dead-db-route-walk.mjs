#!/usr/bin/env node
/**
 * Walk every public route against a server whose database cannot answer.
 *
 * Route discovery is from the app, never from a hand-kept list:
 *   1. .next/prerender-manifest.json - the pages the build actually prerendered (concrete paths).
 *   2. public/offline-content/v1/sitemap-entries.json - the baked sitemap, 3k+ concrete public URLs,
 *      which is where detail pages come from even when a failed build-time read left them
 *      un-prerendered (see src/lib/data/prerender-safety.ts: that is by design).
 *   3. public/manus-routes.json - the static route inventory, for pages that carry no dynamic segment.
 *
 * A route that cannot be reached at all is a failure, not a gap: the point of this walk is to find
 * the route nobody listed.
 *
 * Usage:
 *   node scripts/dead-db-route-walk.mjs --base http://127.0.0.1:3111 --out walk.md --json walk.json
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};
const base = opt('base', 'http://127.0.0.1:3111').replace(/\/$/, '');
const outMd = opt('out', 'dead-db-route-walk.md');
const outJson = opt('json', 'dead-db-route-walk.json');
const maxRoutes = Number(opt('max-routes', '0'));
const concurrency = Number(opt('concurrency', '4'));
const perRequestTimeout = Number(opt('timeout', '25000'));

// Signed-in surfaces are allowed to fail under a restriction; sign-in failing is correct behaviour.
// They are walked and reported, but they never decide the exit code.
const SIGNED_IN = [/^\/admin(\/|$)/, /^\/profile(\/|$)/, /^\/favorites(\/|$)/, /^\/settings(\/|$)/, /^\/onboarding(\/|$)/, /^\/wird(\/|$)/, /^\/auth(\/|$)/];
const NOT_HTML = [/^\/api(\/|$)/, /^\/sitemap/, /^\/llms\.txt/, /^\/robots\.txt/, /^\/manifest/];

const discovered = new Map();
const add = (path, source) => {
  if (!path || typeof path !== 'string') return;
  const clean = path.split('#')[0];
  if (!clean.startsWith('/')) return;
  if (!discovered.has(clean)) discovered.set(clean, source);
};

// 1. What the build actually prerendered.
const manifestPath = '.next/prerender-manifest.json';
if (existsSync(manifestPath)) {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  for (const route of Object.keys(manifest.routes ?? {})) add(route, 'prerender-manifest');
  for (const route of Object.keys(manifest.dynamicRoutes ?? {})) {
    // A dynamic route with fallback false is only reachable through the params its
    // generateStaticParams returned, and those are in `routes` above. Fallback true means any
    // value renders, and the sitemap is the honest source of which values exist.
    if (manifest.dynamicRoutes[route]?.fallback) add(route.replace(/\/\[[^\]]+\]/g, ''), 'prerender-manifest');
  }
} else {
  console.warn('[walk] no .next/prerender-manifest.json: the build output is missing, so only the sitemap and the route inventory are walked');
}

// 2. The baked sitemap: concrete public URLs, both languages.
const sitemapPath = 'public/offline-content/v1/sitemap-entries.json';
if (existsSync(sitemapPath)) {
  const baked = JSON.parse(readFileSync(sitemapPath, 'utf8'));
  for (const entry of baked.entries ?? []) {
    try {
      add(new URL(entry.url).pathname, 'sitemap');
    } catch {
      // a malformed entry is the sitemap's problem, not this walk's
    }
  }
}

// 3. The static route inventory.
if (existsSync('public/manus-routes.json')) {
  const routes = JSON.parse(readFileSync('public/manus-routes.json', 'utf8'));
  for (const route of routes.routes ?? []) add(route.path, 'route-inventory');
}

// Search needs a query to exercise its data path, and the query is the point of the route.
add('/search?q=%D8%A7%D9%84%D8%B5%D9%84%D8%A7%D8%A9', 'search');
add('/en/search?q=prayer', 'search');
add('/api/health', 'health');

let routes = [...discovered.keys()].sort();
const excluded = { signedIn: 0, notHtml: 0 };
routes = routes.filter((path) => {
  if (SIGNED_IN.some((re) => re.test(path))) {
    excluded.signedIn += 1;
    return false;
  }
  if (NOT_HTML.some((re) => re.test(path))) {
    excluded.notHtml += 1;
    return false;
  }
  return true;
});
const totalDiscovered = routes.length;
if (maxRoutes > 0) routes = routes.slice(0, maxRoutes);

const FAIL_MARKERS = [
  'Internal Server Error',
  'Application error: a server-side exception',
  'Application error: a client-side exception',
  'حدث خطأ غير متوقع',
];
const DEGRADE_MARKERS = [
  'النسخة المحلية',
  'local copy',
  'غير متاح',
  'unavailable',
  'تعذر تحميل',
  'لم نتمكن',
];

function readable(html) {
  const main = /<main[^>]*>([\s\S]*?)<\/main>/i.exec(html);
  const withoutScripts = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  const text = withoutScripts.replace(/\s+/g, ' ').trim();
  const mainText = main ? main[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : '';
  return {
    text,
    letters: (text.match(/\p{L}/gu) ?? []).length,
    mainLetters: (mainText.match(/\p{L}/gu) ?? []).length,
  };
}

async function walk(path) {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), perRequestTimeout);
  let status = 0;
  let html = '';
  let error = '';
  try {
    const res = await fetch(base + path, {
      signal: controller.signal,
      redirect: 'manual',
      headers: { 'user-agent': 'zikr-dead-db-walk/1.0', accept: 'text/html' },
    });
    status = res.status;
    html = await res.text();
  } catch (e) {
    error = e.name === 'AbortError' ? `timed out after ${perRequestTimeout}ms` : String(e.cause?.code ?? e.message);
  } finally {
    clearTimeout(timer);
  }
  const ms = Date.now() - started;
  const { text, letters, mainLetters } = readable(html);
  const markers = [];
  for (const marker of FAIL_MARKERS) if (html.includes(marker)) markers.push(`fail:${marker}`);
  for (const marker of DEGRADE_MARKERS) if (text.includes(marker)) markers.push(`degrade:${marker}`);
  if (/__next_error__/.test(html)) markers.push('fail:__next_error__');

  let verdict;
  if (error) verdict = 'fails';
  else if (status >= 400) verdict = 'fails';
  else if (status >= 300) verdict = 'redirect';
  else if (letters < 200) verdict = 'fails';
  else if (markers.some((m) => m.startsWith('fail:'))) verdict = 'fails';
  else if (letters < 400 || markers.some((m) => m.startsWith('degrade:'))) verdict = 'degraded';
  else verdict = 'serves';

  return { path, status, ms, bytes: html.length, letters, mainLetters, verdict, markers, error, source: discovered.get(path) };
}

const results = [];
let cursor = 0;
async function worker() {
  while (cursor < routes.length) {
    const path = routes[cursor++];
    const result = await walk(path);
    results.push(result);
    console.log(`${result.verdict.padEnd(8)} ${String(result.status).padEnd(4)} ${String(result.ms).padStart(6)}ms ${String(result.letters).padStart(6)}L ${path}${result.markers.length ? '  [' + result.markers.join(',') + ']' : ''}${result.error ? '  ERR ' + result.error : ''}`);
  }
}
await Promise.all(Array.from({ length: concurrency }, worker));
results.sort((a, b) => a.path.localeCompare(b.path));

const bucket = (verdict) => results.filter((r) => r.verdict === verdict);
const serves = bucket('serves');
const degraded = bucket('degraded');
const fails = bucket('fails');
const redirects = bucket('redirect');
const red = fails.length > 0;

const lines = [
  '# Public routes with the database unreachable',
  '',
  `- base: ${base}`,
  `- discovered: ${totalDiscovered} public routes (prerender manifest + baked sitemap + route inventory), walked: ${results.length}`,
  `- excluded: ${excluded.signedIn} signed-in route(s) (allowed to fail), ${excluded.notHtml} non-HTML route(s)`,
  `- **total ${results.length}: serves ${serves.length}, degraded ${degraded.length}, fails ${fails.length}, redirect ${redirects.length}**`,
  red ? '- **RED: at least one public route does not serve with the database gone.**' : '- every public route walked serves or degrades in its own words.',
  '',
  '## Fails',
  '',
  ...(fails.length
    ? fails.map((r) => `- \`${r.path}\` ${r.status || r.error} - ${r.error || `${r.letters} letters, markers: ${r.markers.join(', ') || 'none'}`}`)
    : ['_none_']),
  '',
  '## Degraded',
  '',
  ...(degraded.length
    ? degraded.map((r) => `- \`${r.path}\` ${r.status} ${r.ms}ms - ${r.letters} letters, notices: ${r.markers.join(', ') || 'none'}`)
    : ['_none_']),
  '',
  '## Serves',
  '',
  ...(serves.length ? serves.map((r) => `- \`${r.path}\` ${r.status} ${r.ms}ms - ${r.letters} letters`) : ['_none_']),
  '',
  '## Redirects',
  '',
  ...(redirects.length ? redirects.map((r) => `- \`${r.path}\` ${r.status}`) : ['_none_']),
  '',
  '## What this walk does not cover',
  '',
  '- The Cloudflare Worker: no CPU ceiling, no 1102s, no D1 read cache. This runs `next start` on a runner.',
  '- Signed-in surfaces, excluded above on purpose: under a restriction sign-in failing is correct.',
  '',
];
writeFileSync(outMd, lines.join('\n'));
writeFileSync(outJson, JSON.stringify({ base, totalDiscovered, walked: results.length, serves: serves.length, degraded: degraded.length, fails: fails.length, results }, null, 1));
console.log(`\n${results.length} walked: serves ${serves.length}, degraded ${degraded.length}, fails ${fails.length} -> ${red ? 'RED' : 'GREEN'}`);
process.exit(red ? 1 : 0);
