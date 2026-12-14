import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { migrationInventory, assertFreshAndroidPack } from '../lib/android-pack-freshness.mjs';

const directory = mkdtempSync(path.join(os.tmpdir(), 'android-pack-test-'));
try {
  assert.throws(() => migrationInventory(directory), /No Supabase migrations/);
  const newest = '20991231235900_future_numbered_migration.sql';
  const older = '20261001000000_old_migration.sql';
  writeFileSync(path.join(directory, 'README.md'), 'not a migration');
  writeFileSync(path.join(directory, older), 'select 1;');
  const old = migrationInventory(directory);
  writeFileSync(path.join(directory, newest), 'select 2;');
  const expected = migrationInventory(directory);
  const manifest = { version: '20261214-20261214120000' };
  assert.equal(expected.count, 2);
  assert.equal(expected.latest, newest);
  assert.throws(() => assertFreshAndroidPack(manifest, expected), new RegExp(newest));
  assert.throws(() => assertFreshAndroidPack({ ...manifest, migrations: old }, expected), new RegExp(newest));
  assert.equal(assertFreshAndroidPack({ ...manifest, migrations: expected }, expected), newest);
  writeFileSync(path.join(directory, older), 'select 3;');
  assert.throws(() => assertFreshAndroidPack({ ...manifest, migrations: expected }, migrationInventory(directory)), new RegExp(newest));
  console.log('Android pack freshness: rejects missing, older, and changed inventories; accepts verified future-numbered migration IDs.');
} finally {
  rmSync(directory, { recursive: true, force: true });
}
