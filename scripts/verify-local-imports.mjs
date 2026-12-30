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

// Which characters are string or comment text rather than code. A test that exercises an import
// analyser has to contain import statements as fixture strings, and this check used to read those
// fixtures as real imports: it reported unresolved modules that the file never imports. The mask
// says which characters are data. An import statement is only an import when it starts in code.
function codeMask(text) {
  const masked = new Uint8Array(text.length);
  let state = 'code';
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    const next = text[i + 1];
    if (state === 'code') {
      if (char === '/' && next === '/') { state = 'lineComment'; masked[i] = 1; continue; }
      if (char === '/' && next === '*') { state = 'blockComment'; masked[i] = 1; continue; }
      if (char === "'") { state = 'single'; masked[i] = 1; continue; }
      if (char === '"') { state = 'double'; masked[i] = 1; continue; }
      if (char === '`') { state = 'template'; masked[i] = 1; continue; }
      continue;
    }
    masked[i] = 1;
    if (char === '\\') { if (i + 1 < text.length) { masked[i + 1] = 1; i += 1; } continue; }
    if (state === 'lineComment') { if (char === '\n') { masked[i] = 0; state = 'code'; } continue; }
    if (state === 'blockComment') { if (char === '*' && next === '/') { masked[i + 1] = 1; i += 1; state = 'code'; } continue; }
    if (state === 'single' && char === "'") { state = 'code'; continue; }
    if (state === 'double' && char === '"') { state = 'code'; continue; }
    if (state === 'template' && char === '`') { state = 'code'; continue; }
  }
  return masked;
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
    const text = readFileSync(file, 'utf8');
    const masked = codeMask(text);
    let skippedAsData = 0;
    for (const match of text.matchAll(importPattern)) {
      if (masked[match.index] === 1) { skippedAsData += 1; continue; }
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

// Self-check on the mask, so a later edit cannot quietly turn fixture strings back into imports or
// turn the mask into a no-op that skips real ones.
{
  const fixture = "const HEAD = 'import { A } from \"./missing\";\n';\nimport { B } from './real';\n";
  const masked = codeMask(fixture);
  const starts = [...fixture.matchAll(importPattern)].map((match) => [match.index, masked[match.index] === 1]);
  const inData = starts.filter(([, isData]) => isData).length;
  const inCode = starts.filter(([, isData]) => !isData).length;
  if (inData !== 1 || inCode !== 1) {
    console.error(`❌ local import scanner self-check failed: expected 1 fixture string and 1 real import, saw ${inData} and ${inCode}`);
    process.exit(1);
  }
}

console.log('✅ Local import smoke check passed');
