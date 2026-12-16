import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

export function migrationInventory(directory = 'supabase/migrations') {
  const files = readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /^\d{14}_.+\.sql$/.test(entry.name))
    .map((entry) => entry.name).sort();
  if (!files.length) throw new Error('No Supabase migrations found; cannot verify the Android data pack.');
  const hash = createHash('sha256');
  for (const file of files) {
    const contentHash = createHash('sha256').update(readFileSync(path.join(directory, file))).digest('hex');
    hash.update(`${file}\t${contentHash}\n`);
  }
  return { latest: files.at(-1), count: files.length, sha256: hash.digest('hex') };
}

export function assertFreshAndroidPack(manifest, expected = migrationInventory()) {
  const actual = manifest.migrations;
  if (actual?.latest !== expected.latest || actual.count !== expected.count || actual.sha256 !== expected.sha256) {
    throw new Error(`Android data pack ${manifest.version ?? '(unknown version)'} is not verified through ${expected.latest} (snapshot watermark: ${actual?.latest ?? 'none'}; the migration inventory must also match). Run ZIKR Offline Content Snapshot against production and merge the validated snapshot before building this release.`);
  }
  return expected.latest;
}
