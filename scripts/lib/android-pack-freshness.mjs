import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

/**
 * The watermark, scoped to the tables the exporter actually reads.
 *
 * A whole-inventory watermark fails for migrations that cannot change a byte of the pack: on
 * 21 December main held six newer migrations and every one of them was video, studio or
 * social-publish infrastructure. A guard that demands a re-export for those is a guard people
 * learn to satisfy by ceremony, and a guard satisfied by ceremony is one they ignore.
 *
 * A table is "named" only where SQL names it - qualified as public.<table>, or after a DML/DDL
 * keyword. A bare identifier match is too loose: studio_library.sql mentions "children's stories
 * included" in a comment, and matching `stories` there would bump the watermark for a migration
 * that cannot touch the pack. 266 of 634 migrations match the loose form; 237 match this one.
 *
 * What the narrowing gives up, written down rather than discovered: a migration that changes how
 * a content table is read without naming it - a view the exporter reads through, a function it
 * calls, a policy that changes which rows come back, a rename it would notice only by failing -
 * does not bump the watermark. The textual match errs toward extra bumps, never missed ones; the
 * missed direction is not detectable from filenames.
 */
const SQL_KEYWORDS_BEFORE_A_TABLE = "from|join|into|update|table|truncate";

export function scopedMigrationInventory(tables, directory = 'supabase/migrations') {
  const names = [...new Set(tables)].sort();
  if (!names.length) throw new Error('No content tables were declared; the scoped watermark would cover nothing.');
  const alternation = [...names].sort((a, b) => b.length - a.length).join('|');
  const named = new RegExp(
    `(?:\\bpublic\\s*\\.\\s*(?:${alternation})\\b)|(?:\\b(?:${SQL_KEYWORDS_BEFORE_A_TABLE})\\s+(?:public\\s*\\.\\s*)?(?:${alternation})\\b)`,
    'i',
  );
  const files = readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /^\d{14}_.+\.sql$/.test(entry.name))
    .map((entry) => entry.name).sort()
    .filter((file) => named.test(readFileSync(path.join(directory, file), 'utf8')));
  if (!files.length) throw new Error('No migration names a table the offline export reads; the scoped watermark cannot be computed.');
  const hash = createHash('sha256');
  for (const file of files) {
    const contentHash = createHash('sha256').update(readFileSync(path.join(directory, file))).digest('hex');
    hash.update(`${file}\t${contentHash}\n`);
  }
  return { latest: files.at(-1), count: files.length, sha256: hash.digest('hex'), tables: names };
}


/**
 * The tables the exporter reads, read out of the exporter itself.
 *
 * The alternative was a second list of "tables that matter", and a hand-maintained list is the
 * next thing that drifts - silently, and in the dangerous direction: someone adds a table to the
 * export and forgets the list, and the guard stops covering the thing it exists for. The exporter
 * declares its datasets as [dataset, table, filters...] rows, so the scope is read from that
 * declaration at the moment the guard runs. Adding a dataset there widens the guard with no other
 * edit, and an old stamp that covered fewer tables is refused rather than trusted.
 */
export function exporterTables(sourcePath = 'scripts/export-offline-content.mjs') {
  const source = readFileSync(sourcePath, 'utf8');
  const block = source.match(/const datasets = \[([\s\S]*?)\n\];/);
  if (!block) throw new Error(`Could not find the datasets declaration in ${sourcePath}; the scoped watermark cannot be computed.`);
  const tables = [...block[1].matchAll(/^\s*\[\s*'[a-z_]+'\s*,\s*'([a-z_]+)'/gm)].map((match) => match[1]);
  if (!tables.length) throw new Error(`The datasets declaration in ${sourcePath} named no tables.`);
  return [...new Set(tables)].sort();
}

export function assertFreshAndroidPack(manifest, expected = scopedMigrationInventory(exporterTables())) {
  const actual = manifest.migrations;
  if (actual?.latest !== expected.latest || actual.count !== expected.count || actual.sha256 !== expected.sha256) {
    throw new Error(`Android data pack ${manifest.version ?? '(unknown version)'} is not verified through ${expected.latest} (snapshot watermark: ${actual?.latest ?? 'none'}; the migration inventory must also match). Run ZIKR Offline Content Snapshot against production and merge the validated snapshot before building this release.`);
  }
  // The table set is part of the watermark. Without this comparison, widening the exporter would
  // keep passing a stamp computed against a narrower set - the one direction a stale stamp must
  // not survive.
  const actualTables = [...(actual?.tables ?? [])].sort().join(',');
  const expectedTables = [...(expected.tables ?? [])].sort().join(',');
  if (actualTables !== expectedTables) {
    throw new Error(
      `Android data pack ${manifest.version ?? '(unknown version)'} was stamped against a different set of content tables (${actualTables || 'none'} vs ${expectedTables || 'none'}); re-run the export so the watermark covers what the exporter now reads.`,
    );
  }
  return expected.latest;
}
