// A quarantined migration must not be dispatchable, and the list of dispatchers must stay complete.
//
// On 2026-12-15 the same file, 20261216120000_arabic_search_hamza_fold.sql, was listed in two workflows
// that send migrations to production. One of them was fixed and the other was not, so the file stayed one
// blank dispatch away from running the single-transaction rewrite that timed out on this instance. The
// rule was in a person's head; this file puts it in the repository.
//
// These cases fail when: the quarantined file reappears in any dispatcher's list, an apply step loses the
// input gate that makes a blank dispatch do nothing, or a workflow that posts to the database endpoint is
// missing from docs/db/MIGRATION_DISPATCHERS.md.

import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const WORKFLOWS = ".github/workflows";
const INVENTORY = "docs/db/MIGRATION_DISPATCHERS.md";
const QUARANTINED = "20261216120000";

/**
 * Workflows that can send a migration to the database: they name a migration FILE and post to the query
 * endpoint.
 *
 * The file pattern is the test, not the directory. migration-coverage-full-sweep.yml names the directory
 * in a paths filter and reads through the same endpoint, and it dispatches nothing: reading the directory
 * name as the signal made a read-only reporter into a migration dispatcher and failed this guard on it
 * (2026-12-31). A dispatcher names a versioned file, because that is what it has to send.
 */
const MIGRATION_FILE = /supabase\/migrations\/\d{14}_[a-z0-9_]+\.sql/;
const dispatchers = readdirSync(WORKFLOWS)
  .filter((name) => name.endsWith(".yml"))
  .map((name) => ({ name, path: join(WORKFLOWS, name), source: readFileSync(join(WORKFLOWS, name), "utf8") }))
  .filter(({ source }) => MIGRATION_FILE.test(source) && /database\/query/.test(source));

assert.ok(dispatchers.length >= 5, `expected the known dispatchers, found ${dispatchers.length}`);

// 1. The quarantined file is in nobody's list. This reads the values, not the prose: a line that names a
// migration file as a YAML value is a dispatch target, and a line inside a comment is an explanation of why
// it is not one. A rule that greps the whole file would fail on the comment that exists to prevent the
// dispatch, which is the shape #581 was about.
const listedFiles = (source) =>
  source
    .split("\n")
    .filter((line) => !/^\s*#/.test(line))
    .map((line) => line.match(/supabase\/migrations\/(\d{14})_([a-z0-9_]+)\.sql/))
    .filter(Boolean)
    .map((match) => ({ version: match[1], name: match[2] }));

// 4. Every production migration dispatcher executes only from the reviewed main branch
// and behind the protected production environment. The condition is job-level so a manual
// dispatch from a feature ref is skipped before environment secrets or the Management API
// token become available. Step-level input gates remain separate below.
for (const workflow of dispatchers) {
  assert.match(
    workflow.source,
    /^    if: github\.ref == ['"]refs\/heads\/main['"]$/m,
    `${workflow.name}: the migration job must run only from refs/heads/main`,
  );
  assert.match(
    workflow.source,
    /^    environment: production$/m,
    `${workflow.name}: the migration job must use the protected production environment`,
  );
}

for (const workflow of dispatchers) {
  for (const file of listedFiles(workflow.source)) {
    assert.notEqual(
      file.version,
      QUARANTINED,
      `${workflow.name} lists ${file.version}_${file.name}.sql, which this repository has recorded as never to be dispatched on this instance`,
    );
  }
}

// 2. Every dispatcher is in the inventory, so a new one cannot appear unlisted.
const inventory = readFileSync(INVENTORY, "utf8");
for (const workflow of dispatchers) {
  assert.ok(
    inventory.includes(workflow.name),
    `${workflow.name} can dispatch a migration but is missing from ${INVENTORY}`,
  );
}

// 3. A dispatcher that takes an `only` input applies nothing without it. These are shape checks on the
// workflow source, named as such: they assert the gate is written, not that GitHub honours it. What the
// gate does at runtime is the dispatch's own log.
for (const workflow of dispatchers) {
  if (!/^ {6}only:/m.test(workflow.source)) continue;
  assert.match(
    workflow.source,
    /if: \$\{\{ inputs\.only != '' \}\}/,
    `${workflow.name}: the apply step must run only when the caller named files`,
  );
  assert.match(
    workflow.source,
    /if \[ "\$files" = "all" \]/,
    `${workflow.name}: the word all is what applies the list, so a blank input cannot`,
  );
}

console.log(`migration dispatch guard: ${dispatchers.length} dispatchers, none can run ${QUARANTINED}, all listed`);
