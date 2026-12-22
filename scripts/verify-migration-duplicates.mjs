import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MIGRATIONS_DIR = join(ROOT, 'supabase', 'migrations');

// Immutable legacy duplicates that are already recorded as separate versions
// in the production migration ledger. Keep both files unchanged; deleting one
// would desynchronize local migration files from the production history.
const ALLOWED_LEGACY_DUPLICATES = [
  [
    '20261001212603_video_pipeline_hardening_20261002.sql',
    '20261002000001_video_pipeline_hardening.sql',
  ],
  [
    '20261002125440_remote_history_marker_video_automation.sql',
    '20261002125451_remote_history_marker_video_automation.sql',
  ],
  // The same safe DROP INDEX IF EXISTS migration was applied once directly
  // and once reconciled into the production migration ledger. Both versions
  // now exist in Supabase history, so preserve both immutable source files.
  [
    '20261015020000_remove_duplicate_nonunique_indexes.sql',
    '20261015023317_remove_duplicate_nonunique_indexes.sql',
  ],
  // The connected Supabase migration tool recorded this idempotent deny-policy
  // migration twice under two distinct versions. Preserve both immutable ledger
  // entries, with byte-identical SQL, so repository and production histories align.
  [
    '20261028112823_social_credentials_explicit_deny_policies.sql',
    '20261028112833_social_credentials_explicit_deny_policies.sql',
  ],
];

const files = readdirSync(MIGRATIONS_DIR)
  .filter((file) => file.endsWith('.sql'))
  .sort();
// A version prefix is the key Supabase records an applied migration under, so two files that
// share one cannot both be recorded: the second to apply fails the schema_migrations primary key,
// or the tool skips it, depending on the tool. This check compared content hashes only, which
// cannot see that - on 2026-12-22 two files shared 20261222120000 with different SQL, this check
// stayed green, and the Quality Gate merged the collision. The version is the filename prefix and
// a shared namespace across every lane and every day, so it is grouped and asserted here, before
// the hashes, with the colliding filenames named.
const VERSION_PREFIX = /^(\d{14})_.*\.sql$/;
const versions = new Map();
for (const file of files) {
  const match = VERSION_PREFIX.exec(file);
  if (!match) continue;
  const group = versions.get(match[1]) ?? [];
  group.push(file);
  versions.set(match[1], group);
}
const versionCollisions = [...versions.entries()].filter(([, group]) => group.length > 1);
if (versionCollisions.length > 0) {
  console.error('[migration-duplicates] Two or more migrations share a version prefix:');
  for (const [version, group] of versionCollisions) {
    console.error(`--- ${version}`);
    for (const file of group.sort()) console.error(file);
  }
  console.error(
    'Rename the one that has not been applied yet to a free version and leave the applied one alone. ' +
      'If the renamed file has already been applied under the shared version, move its schema_migrations row ' +
      'with it rather than running it again: the version key is what would skip it.',
  );
  process.exit(1);
}

const hashes = new Map();

for (const file of files) {
  const content = readFileSync(join(MIGRATIONS_DIR, file));
  const hash = createHash('sha256').update(content).digest('hex');
  const group = hashes.get(hash) ?? [];
  group.push(file);
  hashes.set(hash, group);
}

const normalizeGroup = (group) => [...group].sort().join('\n');
const actualDuplicates = [...hashes.values()]
  .filter((group) => group.length > 1)
  .map(normalizeGroup)
  .sort();
const allowedDuplicates = ALLOWED_LEGACY_DUPLICATES
  .map(normalizeGroup)
  .sort();

const missingAllowedFiles = ALLOWED_LEGACY_DUPLICATES.flat().filter(
  (file) => !files.includes(file),
);

if (missingAllowedFiles.length > 0) {
  console.error(
    '[migration-duplicates] Expected legacy migration file(s) missing:',
    missingAllowedFiles.join(', '),
  );
  process.exit(1);
}

if (JSON.stringify(actualDuplicates) !== JSON.stringify(allowedDuplicates)) {
  console.error('[migration-duplicates] Unexpected duplicate SQL migration content found.');
  console.error('Expected historical duplicate groups:');
  for (const group of allowedDuplicates) console.error(`---\n${group}`);
  console.error('Actual duplicate groups:');
  for (const group of actualDuplicates) console.error(`---\n${group}`);
  console.error(
    'Do not delete or rewrite applied migrations. Add a new forward migration and review the duplicate history explicitly.',
  );
  process.exit(1);
}

for (const group of ALLOWED_LEGACY_DUPLICATES) {
  const [first, second] = group;
  const firstHash = createHash('sha256')
    .update(readFileSync(join(MIGRATIONS_DIR, first)))
    .digest('hex');
  const secondHash = createHash('sha256')
    .update(readFileSync(join(MIGRATIONS_DIR, second)))
    .digest('hex');
  if (firstHash !== secondHash) {
    console.error(
      `[migration-duplicates] Legacy duplicate pair changed unexpectedly: ${first} / ${second}`,
    );
    process.exit(1);
  }
}

console.log(
  `[migration-duplicates] OK: ${files.length} migration files; ${ALLOWED_LEGACY_DUPLICATES.length} documented immutable legacy duplicate groups; no new duplicates.`,
);
