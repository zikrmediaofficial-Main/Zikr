import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scopedMigrationInventory, assertFreshAndroidPack } from '../lib/android-pack-freshness.mjs';

const directory = mkdtempSync(path.join(os.tmpdir(), 'android-pack-test-'));
const tables = ['articles', 'duas'];
try {
  assert.throws(() => scopedMigrationInventory(tables, directory), /No migration names a table/);
  const newest = '20991231235900_future_numbered_migration.sql';
  const older = '20261001000000_old_migration.sql';
  writeFileSync(path.join(directory, 'README.md'), 'not a migration');
  // Names no content table, so it must not enter the watermark - this is the whole point of the
  // scope, and studio_library.sql matching "children's stories included" in a comment is why the
  // match is positional rather than a bare word.
  writeFileSync(path.join(directory, '20260901000000_an_infrastructure_migration.sql'), 'create table if not exists public.workers (id int);');
  writeFileSync(path.join(directory, older), 'update duas set published = false;');
  const old = scopedMigrationInventory(tables, directory);
  writeFileSync(path.join(directory, newest), 'select 1 from public.articles;');
  const expected = scopedMigrationInventory(tables, directory);
  const manifest = { version: '20261214-20261214120000' };
  assert.equal(expected.count, 2, 'a migration that names no content table must stay out of the watermark');
  assert.equal(expected.latest, newest);
  assert.deepEqual(expected.tables, ['articles', 'duas']);
  assert.throws(() => assertFreshAndroidPack(manifest, expected), new RegExp(newest));
  assert.throws(() => assertFreshAndroidPack({ ...manifest, migrations: old }, expected), new RegExp(newest));
  assert.equal(assertFreshAndroidPack({ ...manifest, migrations: expected }, expected), newest);
  // A stamp computed against fewer tables is refused, which is what makes a widened exporter
  // invalidate an old stamp instead of passing on a narrower one.
  assert.throws(
    () => assertFreshAndroidPack({ ...manifest, migrations: { ...expected, tables: ['articles'] } }, expected),
    /different set of content tables/,
  );
  writeFileSync(path.join(directory, older), 'update duas set published = true;');
  assert.throws(() => assertFreshAndroidPack({ ...manifest, migrations: expected }, scopedMigrationInventory(tables, directory)), new RegExp(newest));
  console.log('Android pack freshness: the watermark covers only migrations that name a content table, and rejects a missing, older, changed, or narrower-scoped stamp.');
} finally {
  rmSync(directory, { recursive: true, force: true });
}
