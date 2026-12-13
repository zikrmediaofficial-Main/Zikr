// Regenerates public/manus-routes.json from the App Router tree.
//
// The manifest is consumed by external route smoke tests and by
// verify-platform-routes.mjs, which fails the build when the two disagree.
// Dynamic segments are written as :slug, matching the verifier's comparison.
// Run this after adding, moving or retiring any page, and move EXPECTED_PLATFORM_PAGES in
// scripts/platform-route-baseline.mjs to match, or the gate fails on the drift:
//   node scripts/generate-manus-routes.mjs
import { readdirSync, existsSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = process.cwd();

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name === 'page.tsx') out.push(full);
  }
  return out;
}

const paths = walk(join(root, 'src', 'app')).map((file) => {
  const rel = relative(join(root, 'src', 'app'), file)
    .replaceAll('\\', '/')
    .slice(0, -'/page.tsx'.length);
  const cleaned = rel
    .split('/')
    .filter(Boolean)
    .filter((segment) => !/^\([^/]+\)$/.test(segment))
    .filter((segment) => segment !== '_private')
    .join('/');
  return '/' + cleaned;
});

const routes = [...new Set(paths.map((path) => path.replace(/\[(.+?)\]/g, ':$1')))].sort();
writeFileSync(
  join(root, 'public', 'manus-routes.json'),
  JSON.stringify({ routes: routes.map((path) => ({ path })) }, null, 2) + '\n',
);
console.log(`manus route manifest: ${routes.length} routes`);
