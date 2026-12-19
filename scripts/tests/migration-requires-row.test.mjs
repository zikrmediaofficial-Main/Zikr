#!/usr/bin/env node
/**
 * The class of a migration file, read from its header.
 *
 * A data migration's guard raises unless the row it names exists, so it cannot pass a replay
 * against an empty database. The fix on 2026-12-20 was to teach the checker to recognise the class,
 * not to soften the guard - so these tests pin both halves: a marked file is recognised, and an
 * unmarked file carrying the same guard is not.
 */
import assert from 'node:assert/strict';
import { declaresRequiresRow, requiresRowProblems } from '../lib/migration-class.mjs';

const MARKED = `-- migration: requires-row
--
-- Refuses unless the row it names exists.
begin;
select 1;
commit;
`;

// The same migration with the declaration removed: the guard is identical, the class is not.
const UNMARKED = MARKED.replace('-- migration: requires-row\n', '');

assert.equal(declaresRequiresRow(MARKED), true, 'a header marker is a declaration');
assert.equal(declaresRequiresRow(UNMARKED), false, 'without the marker the file is replayed as usual');

// Only the header declares a class. A marker mentioned after the first statement is prose.
assert.equal(
  declaresRequiresRow(`begin;\n-- migration: requires-row\ndo $$ begin end $$;\ncommit;\n`),
  false,
  'a marker below the first statement does not skip the replay',
);
assert.equal(
  declaresRequiresRow(`-- Leading comment.\n-- migration: requires-row\n-- more prose\nselect 1;\n`),
  true,
  'the marker may sit anywhere in the leading comment block',
);
assert.equal(declaresRequiresRow(`  -- migration:   requires-row\nselect 1;\n`), true, 'whitespace is not significant');

const NAME = '20270107120000_retire_duplicate_kafirun_catalog_row.sql';
assert.deepEqual(
  requiresRowProblems(NAME, [`20270107120000_retire_duplicate_kafirun_catalog_row.rollback.sql`]),
  [],
  'a marked file with a rollback beside the others is complete',
);
assert.match(
  requiresRowProblems(NAME, []).join('\n'),
  /supabase\/rollbacks\/20270107120000_retire_duplicate_kafirun_catalog_row\.rollback\.sql does not exist/,
  'a marked file without a rollback fails',
);
assert.match(
  requiresRowProblems('retire-duplicate.sql', ['retire-duplicate.rollback.sql']).join('\n'),
  /is not <14 digits>_<name>\.sql/,
  'a marked file that is not named like a migration fails',
);

console.log('migration-requires-row: 7 assertions passed');
