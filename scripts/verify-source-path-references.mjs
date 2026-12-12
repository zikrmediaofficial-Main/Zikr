// Fails when a script or test reads a route file that no longer exists.
//
// Route moves are invisible to the route checks: they verify that pages exist,
// not that the files which read those pages by path still point somewhere. A
// move during the 2026 restructure broke the production smoke contract this
// way, one build at a time. This sweeps every source-path literal in one pass.
//
// Run: node scripts/verify-source-path-references.mjs
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = process.cwd();
const scanRoots = ['scripts', 'src', 'config', '.github'];
const failures = [];

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      walk(full, out);
    } else out.push(full);
  }
  return out;
}

const files = scanRoots.flatMap((dir) => walk(join(root, dir)))
  .filter((file) => /\.(mjs|js|ts|tsx|json|ya?ml)$/.test(file))
  .filter((file) => !file.endsWith('verify-source-path-references.mjs'))
  // Generated artifacts are rewritten by prebuild; their snapshot is not a reference.
  .filter((file) => !/\.generated\.(json|ts)$/.test(file));

for (const file of files) {
  const lines = readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, index) => {
    // The marker may sit on the line itself or on the line above it.
    if (line.includes('source-path-ok') || (lines[index - 1] ?? '').includes('source-path-ok')) return;
    for (const match of line.matchAll(/["'`](src\/app\/[A-Za-z0-9\-_/[\]@.]+\.(?:tsx?|mjs|json))["'`]/g)) {
      const candidate = match[1];
      if (candidate.includes('*')) continue;
      if (!existsSync(join(root, candidate))) {
        failures.push(`${relative(root, file)}:${index + 1} reads ${candidate}, which does not exist`);
      }
    }
  });
}

if (failures.length) {
  console.error('Source path reference check failed:');
  for (const failure of failures) console.error('  - ' + failure);
  process.exit(1);
}
console.log(`Source path reference check passed: ${files.length} files scanned.`);
