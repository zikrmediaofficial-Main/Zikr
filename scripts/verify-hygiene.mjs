#!/usr/bin/env node
// Keep repository-wide stale-reference checks aligned with the active CI/release surface.

import path from 'node:path';
import { existsSync, readFileSync, readdirSync } from 'node:fs';

const root = process.cwd();
const failures = [];
const read = (file) => (existsSync(path.join(root, file)) ? readFileSync(path.join(root, file), 'utf8') : '');
const fail = (message) => failures.push(message);

const forbiddenFiles = [
  'AUDIT_REPAIR_FINAL.md',
  'AUDIT_REPAIR_FINAL.txt',
  'AUDIT_REPAIR_FORCE.md',
  'AUDIT_REPAIR_NOTE.md',
  'TEMP_RELEASE_FIX.md',
  'apply_migration.json',
  'apply_rls_cleanup.json',
  'scripts/jobs/process-social.ts',
];

for (const file of forbiddenFiles) {
  if (existsSync(path.join(root, file))) fail(`Stale/temporary artifact must not be tracked: ${file}`);
}

const envExample = read('.env.example');
if (envExample.includes('META_GRAPH_API_VERSION')) {
  fail('Stale environment key META_GRAPH_API_VERSION is still present; use FACEBOOK_GRAPH_API_VERSION.');
}

const packageJson = read('package.json');
try {
  const pkg = JSON.parse(packageJson);
  if (pkg.scripts?.['social:process']) fail('Deprecated social:process script alias is still present.');
  if (pkg.scripts?.['automation:run']) fail('Redundant automation:run alias is still present; use background:jobs.');
} catch (error) {
  fail(`package.json is not valid JSON: ${error instanceof Error ? error.message : 'unknown error'}`);
}

const envAndRuntimeFiles = [
  '.env.example',
  'src/lib/env.ts',
  'capacitor.config.json',
  'vercel.json',
];
const envAndRuntimeDirs = [
  'src/app',
  'src/features',
  'src/components',
  'supabase/functions',
  '.github',
  '.circleci',
  'scripts',
];

const forbiddenEnvironmentKeyPattern = /\b(?:SUPABASE|POSTGRES|JWT)_[A-Z0-9]+_2\b/g;

function scanEnvironmentKeyDrift(relativePath, source) {
  const matches = source.match(forbiddenEnvironmentKeyPattern);
  if (matches?.length) {
    for (const key of [...new Set(matches)]) {
      fail(`Legacy duplicate environment key '${key}' must not be referenced by repository runtime/configuration code.`);
    }
  }
}

const staleRuntimeTokens = [
  'NATIVE_SOCIAL_SYNC_ENABLED',
  'VIDEO_AUTO_PUBLISH',
  'VIDEO_BACKGROUND_BATCH_SIZE',
  'VIDEO_GENERATOR',
  'VIDEO_PUBLISH_SCHEDULE',
  'YOUTUBE_SYNC_SECRET',
  '/api/internal/video-processing',
  '/api/internal/video-generation/daily',
  '/api/internal/youtube-sync',
  'mohamedalaa7785-cpu/Zikr',
  'mohamedalaa7785-afk',
  'zikr-zikrmediaofficial.vercel.app',
  'qjcrvgbgmumwhzxdbgad',
  'eydxvcamhjhajxjrsgym.supabase.co',
  'NEXT_PUBLIC_QURAN_API',
  'NEXT_PUBLIC_HADITH_API',
  'QURAN_AUDIO_CDN_URL',
];

const staticContractFiles = new Set([
  'scripts/verify-scheduler.mjs',
  'scripts/verify-social-publishing.mjs',
  'scripts/verify-ci-architecture.mjs',
  'scripts/verify-release-contract.mjs',
  'scripts/validate-deployment-env.mjs',
  'scripts/verify-project-integrity.mjs',
  'scripts/verify-platform-routes.mjs',
]);

/**
 * A stale token matches when it stands on its own, not when it is the front of a longer identifier.
 */
function staleTokenPattern(token) {
  if (!staleTokenPatterns.has(token)) {
    const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    staleTokenPatterns.set(token, new RegExp(`(^|[^A-Za-z0-9_])${escaped}([^A-Za-z0-9_]|$)`));
  }
  return staleTokenPatterns.get(token);
}

const staleTokenPatterns = new Map();

function scanFile(relativePath) {
  if (relativePath === 'scripts/verify-hygiene.mjs' || staticContractFiles.has(relativePath)) return;
  const full = path.join(root, relativePath);
  if (!existsSync(full)) return;
  let source = '';
  try { source = readFileSync(full, 'utf8'); } catch { return; }
  for (const token of staleRuntimeTokens) {
    // The tokens are identifiers and paths, not prefixes. A plain substring test made
    // `VIDEO_PUBLISH_SCHEDULE` fire on `VIDEO_PUBLISH_SCHEDULER_ENABLED`, which is a different name that
    // happens to start with it, and a guard that cries wolf on a name it does not mean gets switched off.
    // So the search is bounded on identifier characters: the token has to stand alone.
    if (staleTokenPattern(token).test(source)) fail(`Stale runtime reference '${token}' found in ${relativePath}`);
  }
  scanEnvironmentKeyDrift(relativePath, source);
}

function walkRuntime(relativeDir) {
  const absolute = path.join(root, relativeDir);
  if (!existsSync(absolute)) return;
  const entries = readdirSync(absolute, { withFileTypes: true });
  for (const entry of entries) {
    const rel = path.join(relativeDir, entry.name);
    const full = path.join(root, rel);
    if (entry.isDirectory()) {
      walkRuntime(rel);
    } else if (rel === 'scripts/verify-hygiene.mjs' || staticContractFiles.has(rel)) {
      continue;
    } else if (/\.(?:ts|tsx|js|mjs|json|yml|yaml|toml|env)$/i.test(entry.name)) {
      let source = '';
      try { source = readFileSync(full, 'utf8'); } catch { continue; }
      for (const token of staleRuntimeTokens) {
        if (staleTokenPattern(token).test(source)) fail(`Stale runtime reference '${token}' found in ${rel}`);
      }
      scanEnvironmentKeyDrift(rel, source);
    }
  }
}

for (const file of envAndRuntimeFiles) scanFile(file);
for (const dir of envAndRuntimeDirs) walkRuntime(dir);


// Prevent accidental literal "\\n" tokens from being committed where array
// separators were intended to be real source newlines. These tokens can turn
// an otherwise valid TypeScript list into invalid syntax.
function scanLayoutEscapes(relativeDir) {
  const absolute = path.join(root, relativeDir);
  if (!existsSync(absolute)) return;
  for (const entry of readdirSync(absolute, { withFileTypes: true })) {
    const relativePath = path.join(relativeDir, entry.name);
    const full = path.join(root, relativePath);
    if (entry.isDirectory()) {
      scanLayoutEscapes(relativePath);
      continue;
    }
    if (!/\.(?:ts|tsx)$/.test(entry.name)) continue;
    let source = '';
    try { source = readFileSync(full, 'utf8'); } catch { continue; }
    if (/\\n\s{0,4}(?:\{\s*href:|\];)/.test(source)) {
      fail(`Literal newline escape token detected in ${relativePath}; use a real source newline.`);
    }
  }
}

scanLayoutEscapes('src/components/layout');

const nextConfig = read('next.config.ts');
const requiredTraceExclusions = [
  'outputFileTracingExcludes:',
  "'/*'",
  "'./.env.local'",
  "'./.env.*.local'",
];
if (requiredTraceExclusions.some((entry) => !nextConfig.includes(entry))) {
  fail('Next.js output tracing must exclude local environment files from all route traces.');
}
// The Vercel upload ignore list is gone with Vercel. What still matters is that a
// local environment file can never enter the repository at all, so the guard moved
// from the deploy platform's ignore file to git's, and it also refuses to pass when
// such a file is sitting in the checkout.
const gitignorePatterns = new Set(read('.gitignore').split(/\r?\n/).map((line) => line.trim()));
const coversLocalEnv = ['.env.local', '.env.*.local', '.env*'].some((pattern) => gitignorePatterns.has(pattern));
if (!coversLocalEnv) {
  fail('Local environment files must stay out of the repository: .gitignore must list .env.local, .env.*.local or .env*');
}
for (const localEnvFile of ['.env.local', '.env.development.local', '.env.production.local']) {
  if (existsSync(localEnvFile)) {
    fail(`A local environment file is present in the checkout and must never be committed: ${localEnvFile}`);
  }
}

for (const legacyDir of ['app', 'pages', 'src/hooks']) {
  if (existsSync(path.join(root, legacyDir))) fail(`Legacy runtime directory must not exist: ${legacyDir}`);
}

if (failures.length) {
  console.error('REPOSITORY_HYGIENE_CHECK_FAILED');
  for (const failure of failures) console.error(`❌ ${failure}`);
  process.exit(1);
}

console.log('✅ Repository hygiene checks passed');
