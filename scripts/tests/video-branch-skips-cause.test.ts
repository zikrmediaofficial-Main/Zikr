/**
 * A skip says which kind of thing stopped it, and says it in one place.
 *
 * On 2026-12-23 the daily check found fourteen rows in video_branch_skips and had to read Arabic to
 * discover that twelve of them were the seeder asking a second time for a slot it had already filled,
 * while the two that mattered were films the media gate refused at 10.0s and 12.3s. A table where the
 * signal is two in fourteen is a table nobody reads, and the fix is not to delete the twelve: the
 * re-run is real information. The fix is a cause, decided where the row is written.
 *
 * What this holds:
 *
 *   1. the vocabulary in TypeScript and the vocabulary in the migration agree - a value added on one
 *      side and not the other is a row the other side cannot read;
 *   2. every recordSkip call in the seeder declares a cause, so the column cannot fill with nulls from
 *      a call site that forgot;
 *   3. the same-key sentence exists in one file, produced by one function - it was written from eight
 *      places, and eight copies of a sentence disagree in eight ways;
 *   4. the collision guard and the branch loops produce the identical sentence, because they are the
 *      same event and a reader should not have to know which code path recorded it;
 *   5. the signal view excludes the re-run and treats a null cause as signal, which is the
 *      conservative direction for rows written before the column existed.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

import { SKIP_CAUSES, type SkipCause } from "../../src/features/videos/services/seeding-accounting";
import { filmSeedCollisionReason, sameKeySkipReason } from "../../src/features/videos/services/film-seed-guard";

const root = process.cwd();
const read = (relative: string) => readFileSync(path.join(root, relative), "utf8");

// ---- 1. one vocabulary, two places, asserted to agree ---------------------------------------
// The live project recorded this migration as 20261229073801; the 20261223100000 copy that came
// from the old project is kept in supabase/migrations_archive for its history. Read the one the
// database actually has, so this test fails if the applied SQL and the vocabulary drift apart.
const migration = read("supabase/migrations/20261229073801_video_branch_skips_cause.sql");
const declaredInSql = [...migration.matchAll(/'([a-z-]+)'/gu)].map((m) => m[1]);
const causeValuesInSql = new Set(declaredInSql.filter((v) => (SKIP_CAUSES as readonly string[]).includes(v)));
assert.deepEqual(
  [...causeValuesInSql].sort(),
  [...SKIP_CAUSES].sort(),
  "the migration's cause values and the TypeScript vocabulary must be the same set",
);
assert.ok(
  /check \(cause is null or cause in \(/iu.test(migration),
  "the column must allow null (rows written before it) and constrain the rest",
);

// ---- 2. every recorded skip declares a cause ------------------------------------------------
const seeder = read("scripts/jobs/template-video-automation.ts");
const seederLines = seeder.split("\n");
const callStarts = seederLines
  .map((line, index) => (line.includes("recordSkip({") ? index : -1))
  .filter((index) => index >= 0);
assert.ok(callStarts.length >= 25, `expected the seeder's skip sites, found ${callStarts.length}`);

let declared = 0;
for (const start of callStarts) {
  // Walk to the end of the call: the first line whose indentation closes the object.
  const indent = /^\s*/u.exec(seederLines[start])![0];
  const block: string[] = [];
  for (let i = start; i < seederLines.length; i += 1) {
    block.push(seederLines[i]);
    if (i > start && seederLines[i] === `${indent}});`) break;
  }
  const text = block.join("\n");
  const literal = /cause: "([a-z-]+)"/u.exec(text);
  const conditional = /cause: [^\n]*\? "([a-z-]+)" : "([a-z-]+)"/u.exec(text);
  assert.ok(literal || conditional, `a skip recorded at line ${start + 1} does not declare a cause`);
  const declaredCauses = conditional ? [conditional[1], conditional[2]] : [literal![1]];
  for (const cause of declaredCauses) {
    assert.ok(
      (SKIP_CAUSES as readonly string[]).includes(cause as SkipCause),
      `a skip recorded at line ${start + 1} declares an unknown cause "${cause}"`,
    );
  }
  declared += 1;
}
assert.equal(declared, callStarts.length);

// ---- 3. one sentence, one file --------------------------------------------------------------
const SAME_KEY_FRAGMENT = "له طلب بالفعل في يوم القاهرة هذا";
const filesWithSentence: string[] = [];
for (const dir of ["src", "scripts"]) {
  const walk = (relative: string): void => {
    for (const entry of readdirSync(path.join(root, relative), { withFileTypes: true })) {
      const child = path.join(relative, entry.name);
      if (entry.isDirectory()) {
        walk(child);
        continue;
      }
      if (!/\.(?:ts|tsx|mjs)$/u.test(entry.name)) continue;
      // The tests are not production code, and this one names the sentence to look for it.
      if (/\.test\.(?:ts|tsx|mjs)$/u.test(entry.name)) continue;
      if (read(child).includes(SAME_KEY_FRAGMENT)) filesWithSentence.push(child);
    }
  };
  walk(dir);
}
assert.deepEqual(
  filesWithSentence.sort(),
  [path.join("src", "features", "videos", "services", "film-seed-guard.ts")],
  "the same-key sentence must be written in exactly one file, by one function",
);

// ---- 4. the collision guard and the branch loops say the same thing --------------------------
assert.equal(
  filmSeedCollisionReason({ kind: "same-key", row: { id: "req-1", automation_key: "adhkar-morning:19" } }, {
    automationKey: "adhkar-morning:19",
    filmHash: "hash",
  }),
  sameKeySkipReason("adhkar-morning:19"),
  "the collision guard and the branch loops must produce the identical sentence",
);
assert.ok(sameKeySkipReason("quran-khatmah:18:36").includes("quran-khatmah:18:36"), "the sentence names the key");

// ---- 5. the reader's surface ----------------------------------------------------------------
assert.match(
  migration,
  /create or replace view public\.video_branch_skips_signal/iu,
  "the signal view must exist, so a reader counts shortages without filtering a text column",
);
assert.match(
  migration,
  /where cause is distinct from 'duplicate'/iu,
  "the view must drop the re-run rows and keep a null cause as signal",
);
assert.match(
  migration,
  /with \(security_invoker = true\)/iu,
  "the view must not become a way around the table's row level security",
);

// The control centre reads the table through an embed (a view has no foreign key to embed), so it
// filters the re-run out itself. A card that shows "already requested today" in place of the reason
// the slot produced nothing is the defect this whole change is about.
const controlCentre = read("src/features/admin/video-control/control-centre.ts");
assert.ok(
  controlCentre.includes("video_branch_skips(branch,cause,reason_ar,created_at)"),
  "the control centre must read the cause with the skip",
);
assert.match(
  controlCentre,
  /filter\(\(row\) => row\.cause !== "duplicate"\)/u,
  "the control centre must not show a re-run as the reason a slot produced nothing",
);

console.log(
  `skip cause: ${SKIP_CAUSES.length} causes, ${callStarts.length} recorded skips all declare one, ` +
    "one same-key sentence, one signal view",
);
