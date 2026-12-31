import assert from "node:assert/strict";
import type { Client as PgClient } from "pg";

import { run } from "../jobs/reseed-narrative-corpus";

// A dry run must not be able to write, and the suite must be able to prove it.
//
// On 2026-12-31 the re-seed's dry run printed "dry run: nothing written" while the three tables were
// rewritten underneath it. Whether that write came from this runner or from somewhere else holding the
// same credentials, the lesson is the same: a flag read in the right place is not a guarantee, and a
// report of "nothing written" is a claim about the world that nothing in this file had checked.
//
// So the property is asserted where it can be: a run that is not applying puts its own connection in
// read-only mode BEFORE it issues a statement, and never touches a migration file. The fake client
// below throws on any statement that could write, so an accidental write fails this test rather than
// being described in a comment.

type Statement = { text: string; values?: unknown[] };

const WRITE = /\b(insert|update|delete|truncate|alter|drop|create|grant|copy|vacuum|refresh)\b/i;

function fakeClient(statements: Statement[]): PgClient {
  return {
    async query(text: string, values?: unknown[]) {
      statements.push({ text, values });
      if (WRITE.test(text)) throw new Error("a run that is not applying issued a write: " + text.slice(0, 120));
      return { rows: [] as Record<string, unknown>[] };
    },
  } as unknown as PgClient;
}

// 1. The dry run: read-only first, and no migration file executed.
{
  const statements: Statement[] = [];
  const code = await run(fakeClient(statements), { apply: false, confirmation: null, only: [], readback: false });

  assert.equal(code, 0, "a dry run exits 0 - a database that still needs the load is not an error");
  assert.equal(
    statements[0]?.text,
    "SET default_transaction_read_only = on",
    "the dry run must make its own connection read-only before it issues any statement",
  );
  assert.equal(
    statements.some((statement) => /narrative_corpus_reseed/.test(statement.text)),
    false,
    "the dry run must never execute a migration file",
  );
  assert.ok(statements.length > 3, "the dry run still reports: it reads the counts it prints");
}

// 2. An apply with the wrong confirmation: refused, and refused before anything is executed.
{
  const statements: Statement[] = [];
  const code = await run(fakeClient(statements), { apply: true, confirmation: "RESEED_NARRATIVE_CORPUS 1 nope", only: [], readback: false });

  assert.equal(code, 2, "a write without the exact confirmation string is refused");
  assert.equal(
    statements.some((statement) => /narrative_corpus_reseed|^\s*begin\s*;/i.test(statement.text)),
    false,
    "the confirmation is checked before a migration file is read or executed",
  );
}

// 3. The read-back: SELECTs only, on a read-only connection, and it fails when a check is wrong.
{
  const statements: Statement[] = [];
  const code = await run(fakeClient(statements), { apply: false, confirmation: null, only: ["prophets"], readback: true });

  assert.equal(statements[0]?.text, "SET default_transaction_read_only = on", "the read-back is read-only too");
  assert.equal(code, 1, "a read-back against a database that is still wrong fails rather than reporting success");
  const selects = statements.filter((statement) => /^\s*select\b/i.test(statement.text));
  assert.ok(selects.length >= 3, "the read-back issues its checks as SELECTs");
  assert.equal(
    statements.some((statement) => /narrative_corpus_reseed/.test(statement.text)),
    false,
    "the read-back never executes a migration file",
  );
}

// 4. The read-back says the two things the apply says and it did not: how many rows are typed lessons
// against the corpus, and every slug's station count against the corpus. Asserted on the printed
// report, because a check that exists and is never printed is the defect this file was written for.
{
  const statements: Statement[] = [];
  const printed: string[] = [];
  const realLog = console.log;
  console.log = (...args: unknown[]) => {
    printed.push(args.map(String).join(" "));
  };
  try {
    await run(fakeClient(statements), { apply: false, confirmation: null, only: ["prophets"], readback: true });
  } finally {
    console.log = realLog;
  }
  const report = printed.join("\n");
  assert.match(
    report,
    /FAIL prophet_sections rows typed lessons match the corpus \(corpus \d+, database \d+\)/,
    "the read-back must compare the count of rows typed lessons to the corpus",
  );
  assert.match(
    report,
    /FAIL prophets: every corpus slug has the corpus station count in the database \(\d+ corpus slug\(s\), \d+ differ/,
    "the read-back must compare every corpus slug's station count to the database",
  );
  assert.ok(
    statements.some((statement) => /count\(\*\) as n from public\.prophet_sections where section_type = 'lessons'/i.test(statement.text)),
    "the lessons check reads the count it reports",
  );
}

console.log("reseed dry run: read-only before the first statement, no migration executed, read-back reads only");
