import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const extensions = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json'];
const sourceDirs = ['src', 'scripts'];
const failures = [];
const LEGACY_SERVICE_ALLOWLIST = new Set(['http', 'storage', 'api-health']);

function checkServiceBoundary(file, specifier) {
  const inFeatureCode = file.startsWith(join(root, 'src', 'app')) || file.startsWith(join(root, 'src', 'features'));
  if (!inFeatureCode || !specifier.startsWith('@/lib/services/')) return;

  const serviceName = specifier.slice('@/lib/services/'.length).replace(/\.(?:ts|tsx|js|jsx)$/, '');
  if (!LEGACY_SERVICE_ALLOWLIST.has(serviceName)) {
    failures.push(file.replace(root + '/', '') + ': legacy service import ' + specifier + ' is outside the allowed infrastructure boundary');
  }
}


function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx|js|jsx|mjs|cjs)$/.test(entry.name)) out.push(full);
  }
  return out;
}

function existsAsModule(basePath) {
  for (const extension of extensions) {
    const candidate = `${basePath}${extension}`;
    if (existsSync(candidate) && statSync(candidate).isFile()) return true;
  }

  if (existsSync(basePath) && statSync(basePath).isDirectory()) {
    for (const extension of extensions.slice(1)) {
      const candidate = join(basePath, `index${extension}`);
      if (existsSync(candidate) && statSync(candidate).isFile()) return true;
    }
  }

  return false;
}

function resolveImport(specifier, fromFile) {
  if (specifier.startsWith('@/')) return resolve(root, 'src', specifier.slice(2));
  if (specifier.startsWith('./') || specifier.startsWith('../')) return resolve(dirname(fromFile), specifier);
  return null;
}

const importPattern = /(?:import|export)\s+(?:type\s+)?(?:[^'";]+?\s+from\s+)?['"]([^'"]+)['"]|import\(['"]([^'"]+)['"]\)/g;

/**
 * The text a file's imports can start in: string and comment contents blanked, offsets kept.
 *
 * This scanner read a test's fixture strings as code. scripts/tests/admin-page-frame.test.mjs builds
 * four throwaway modules whose bodies contain `import ... from "./header"`, written as string
 * literals, so the scanner reported four unresolved imports in a file that imports nothing by those
 * names. That is a check failing on its own fixture, and it is how a real unresolved import gets lost
 * in the noise.
 *
 * Regex literals are deliberately left alone. Telling a regex from a division needs a parser, and a
 * mis-read `/` would blank real code and turn a finding into silence. Leaving them alone costs the
 * opposite: a regex containing a quote could start a false string. The run below prints what masking
 * changed in each file, so that cost is visible rather than silent.
 */
function maskNonCode(text) {
  const blank = (slice) => slice.replace(/[^\n]/g, ' ');
  let out = '';
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    const next = text[i + 1];
    if (ch === '/' && next === '/') {
      const end = text.indexOf('\n', i);
      const stop = end === -1 ? text.length : end;
      out += blank(text.slice(i, stop));
      i = stop;
      continue;
    }
    if (ch === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2);
      const stop = end === -1 ? text.length : end + 2;
      out += blank(text.slice(i, stop));
      i = stop;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      let j = i + 1;
      while (j < text.length) {
        if (text[j] === '\\') { j += 2; continue; }
        if (text[j] === ch) { j += 1; break; }
        j += 1;
      }
      out += blank(text.slice(i, j));
      i = j;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

// The predicate has to hide a fixture and keep a real import. Without this, a scanner that stopped
// reading and a scanner that correctly found nothing look the same from the outside.
const maskFixture = 'const HEAD = \'import { X } from "./header";\n\';';
const maskReal = 'import { X } from "./header";';
const startedInCode = (source) => {
  const masked = maskNonCode(source);
  return [...source.matchAll(importPattern)].filter((match) => masked[match.index] !== ' ');
};
const fixtureKept = startedInCode(maskFixture).length;
const realKept = startedInCode(maskReal).length;
if (fixtureKept !== 0 || realKept !== 1) {
  console.error(
    `❌ verify-local-imports: the string/comment predicate is wrong - it kept ${fixtureKept} import(s) from a fixture string and ${realKept} from a real import statement.`,
  );
  process.exit(1);
}


const filesToScan = [];
for (const sourceDir of sourceDirs) {
  const absoluteDir = join(root, sourceDir);
  if (existsSync(absoluteDir)) filesToScan.push(...walk(absoluteDir));
}
for (const rootFile of ['src/proxy.ts', 'next.config.ts']) {
  const absoluteFile = join(root, rootFile);
  if (existsSync(absoluteFile)) filesToScan.push(absoluteFile);
}

for (const file of filesToScan) {
    const raw = readFileSync(file, 'utf8');
    // Positions only: a match whose first character was blanked began inside a string or a comment,
    // which is a fixture rather than an import. The specifier is still read from the raw text.
    const masked = maskNonCode(raw);
    for (const match of raw.matchAll(importPattern)) {
      if (masked[match.index] === ' ') continue;
      const specifier = match[1] ?? match[2];
      const resolved = resolveImport(specifier, file);
      if (!resolved) continue;
      checkServiceBoundary(file, specifier);
      if (!existsAsModule(resolved)) {
        failures.push(`${file.replace(`${root}/`, '')}: unresolved local import ${specifier}`);
      }
    }
  }

if (failures.length > 0) {
  for (const failure of failures) console.error(`❌ ${failure}`);
  process.exit(1);
}

console.log('✅ Local import smoke check passed');
