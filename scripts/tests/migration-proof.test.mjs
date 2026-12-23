// A data-only migration declares what it writes, and the apply workflow checks that number.
//
// On 2026-12-23 ten of the fifteen migrations that had never reached the database were refused
// before they ran, because the workflow proves an apply by reading an object back out of the
// catalog and an INSERT creates no object. 20261222140000 is two inserts and died on "this file
// creates no constraint, index, trigger or function".
//
// The declaration is one line in the file. These cases are the line's grammar, the count it
// produces, the verdict on the two counts either side of the apply, and one assertion against the
// real migration so the format cannot drift away from the file that needed it.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { countSql, judgeProof, parseProof } from "../../scripts/migration-proof.mjs";
import { stripSqlComments } from "../lib/source-code.mjs";

const scratch = () => mkdtempSync(join(tmpdir(), "migration-proof-"));
const fileWith = (body) => {
  const path = join(scratch(), "migration.sql");
  writeFileSync(path, body);
  return path;
};

// 1. The plain form.
{
  const proof = parseProof("-- The plan.\n-- proof: public.quran_khatmah_units >= 106\ninsert into ...;\n");
  assert.deepEqual(
    { table: proof.table, floor: proof.floor, where: proof.where },
    { table: "public.quran_khatmah_units", floor: 106, where: null },
  );
  assert.equal(countSql(proof), "select count(*)::text as n from public.quran_khatmah_units");
}

// 2. Scoped by a where clause, which is what a table shared with other writers needs.
{
  const proof = parseProof(
    "-- proof: public.quran_khatmah_units >= 106 where plan_id = (select id from public.quran_khatmah_plans where slug = 'mushaf-khatmah-runs')\n",
  );
  assert.equal(proof.floor, 106);
  assert.equal(proof.where, "plan_id = (select id from public.quran_khatmah_plans where slug = 'mushaf-khatmah-runs')");
  assert.equal(
    countSql(proof),
    "select count(*)::text as n from public.quran_khatmah_units where plan_id = (select id from public.quran_khatmah_plans where slug = 'mushaf-khatmah-runs')",
  );
}

// 3. No declaration is not an error here: the workflow refuses that file itself, and it must be
//    able to tell "declares nothing" from "declares something unreadable".
assert.equal(parseProof("insert into t values (1);\n"), null);

// 4. Two declarations is ambiguous, and a proof with two answers has none.
assert.throws(
  () => parseProof("-- proof: public.a >= 1\n-- proof: public.b >= 2\n"),
  /2 "-- proof:" lines/,
  "two declarations must be refused rather than one of them silently winning",
);

// 5. A bare table name resolves through search_path, so it is refused.
assert.throws(() => parseProof("-- proof: khatmah_units >= 1\n"), /schema-qualified/, "a bare table name must be refused");

// 6. Equality is refused: these files are re-runnable and a second apply writes nothing.
assert.throws(() => parseProof("-- proof: public.a = 1\n"), /is not ">="/, "an equality must be refused");
assert.throws(() => parseProof("-- proof: public.a >= zero\n"), /not a whole number/, "a non-numeric floor must be refused");
assert.throws(() => parseProof("-- proof: public.a >= 0\n"), /positive whole number/, "a floor of zero must be refused");

// 7. A dangling where is a declaration nobody can run.
assert.throws(() => parseProof("-- proof: public.a >= 1 where\n"), /cannot read/, "a dangling where must be refused");

// 8. The verdict on the two counts.
{
  const proof = { floor: 106 };
  assert.equal(judgeProof(proof, 0, 106).ok, true, "the file wrote its rows");
  assert.equal(judgeProof(proof, 0, 105).ok, false, "one row short must fail");
  assert.equal(judgeProof(proof, 0, 400).ok, true, "a floor is a floor, not an equality");

  const already = judgeProof(proof, 106, 106);
  assert.equal(already.ok, true, "a re-apply that writes nothing still leaves the state the file asks for");
  assert.match(already.message, /already held before this run/, "and the run must say so rather than implying it wrote the rows");

  assert.equal(judgeProof(proof, Number.NaN, 106).ok, false, "a count that is not a number must not pass");
}

// 9. The command the workflow runs, end to end.
{
  const good = fileWith("-- proof: public.quran_khatmah_units >= 106\ninsert into x values (1);\n");
  const sql = execFileSync(process.execPath, ["scripts/migration-proof.mjs", "sql", good], { encoding: "utf8" });
  assert.match(sql, /select count\(\*\)::text as n from public\.quran_khatmah_units/);

  const validated = execFileSync(process.execPath, ["scripts/migration-proof.mjs", "validate", good], { encoding: "utf8" });
  assert.match(validated, /public\.quran_khatmah_units >= 106/);

  assert.doesNotThrow(() =>
    execFileSync(process.execPath, ["scripts/migration-proof.mjs", "judge", good, "0", "106"], { encoding: "utf8" }),
  );

  let refused = false;
  try {
    execFileSync(process.execPath, ["scripts/migration-proof.mjs", "judge", good, "0", "105"], { encoding: "utf8" });
  } catch (error) {
    refused = true;
    assert.match(String(error.stderr ?? ""), /ASSERT FAILED/);
  }
  assert.ok(refused, "a count below the floor must exit non-zero");

  // An empty count is not zero: a before-count that was never read must refuse, not read as 0.
  let unread = false;
  try {
    execFileSync(process.execPath, ["scripts/migration-proof.mjs", "judge", good, "", "106"], { encoding: "utf8" });
  } catch (error) {
    unread = true;
    assert.match(String(error.stderr ?? ""), /REFUSED: the before-count is empty/);
  }
  assert.ok(unread, "an unreadable before-count must exit non-zero");

  let malformed = false;
  try {
    execFileSync(process.execPath, ["scripts/migration-proof.mjs", "validate", fileWith("-- proof: khatmah_units >= 1\n")], {
      encoding: "utf8",
    });
  } catch (error) {
    malformed = true;
    assert.match(String(error.stderr ?? ""), /REFUSED/);
  }
  assert.ok(malformed, "a malformed declaration must exit non-zero with REFUSED");
}

// 10. The real file that was blocked. If its declaration is edited, this is what notices.
{
  // The declaration is itself a `--` comment, so stripping would erase the very line under
  // test. The file is therefore read twice, deliberately: once through stripSqlComments for
  // everything the parser judges (the same text the workflow hands to the database, so no
  // other comment in the file can stand in for a statement), and once raw to lift out the
  // single declaration line, which is then the only raw text the parser ever sees.
  const migrationPath = "supabase/migrations/20261222140000_quran_khatmah_run_plan.sql";
  const strippedMigration = stripSqlComments(readFileSync(migrationPath, "utf8"));
  const declaration = readFileSync(migrationPath, "utf8")
    .split("\n")
    .find((line) => /^\s*--\s*proof:/i.test(line));
  assert.ok(declaration, "20261222140000 must carry its `-- proof:` declaration line");
  const proof = parseProof(strippedMigration + "\n" + declaration + "\n");
  assert.ok(proof, "20261222140000 is the file this change exists for; it must declare its proof");
  assert.equal(proof.table, "public.quran_khatmah_units");
  assert.equal(proof.floor, 106, "the file writes one unit per row of its own VALUES list; it has 106 of them");
}

// 11. Views are objects too. Until 2026-12-23 the object list stopped at constraints, indexes,
//     triggers and functions, so a migration that only created a view was refused as "creates
//     nothing" - and the one that did get through was proved by a person reading pg_views by hand.
{
  const workflow = readFileSync(".github/workflows/apply-supabase-migration.yml", "utf8");
  const preflightStart = workflow.indexOf("Say what this run will verify by definition");
  const preflightEnd = workflow.indexOf("Report whether the management token is present");
  assert.ok(preflightStart > 0 && preflightEnd > preflightStart, "the pre-flight step must still be in the workflow");
  const preflight = workflow.slice(preflightStart, preflightEnd);

  assert.match(preflight, /views=\$\(grep[^\n]*create \(or replace \)\?view/, "the pre-flight must collect views");
  assert.match(preflight, /matviews=\$\(grep[^\n]*create materialized view/, "the pre-flight must collect materialized views separately: they are in their own catalog");
  assert.match(
    preflight,
    /\[ -z "\$views" \] && \[ -z "\$matviews" \]/,
    "a file that creates only a view must not be refused as creating nothing",
  );

  const readback = workflow.slice(workflow.indexOf("Read the objects back out of the catalog"));
  assert.match(readback, /from pg_views/, "the read-back must prove a view in pg_views");
  assert.match(readback, /from pg_matviews/, "the read-back must prove a materialized view in pg_matviews, not look for it in pg_views");
  assert.match(readback, /ASSERT FAILED: view \$v does not exist/, "a missing view must fail the run");
}

console.log("✅ A data-only migration declares its proof, a view counts as an object, and the two counts decide the run");
