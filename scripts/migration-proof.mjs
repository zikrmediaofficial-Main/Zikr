#!/usr/bin/env node
/**
 * A data-only migration declares what it writes, and this reads that declaration.
 *
 * The apply workflow proves a migration applied by reading an object back out of the catalog - a
 * constraint, an index, a trigger, a function. A file that only inserts rows creates no object, so
 * that proof has nothing to read and the workflow refuses before it runs. On 2026-12-23 ten of the
 * fifteen migrations that had never reached the database were in that class: 20261222140000 is two
 * inserts and was refused by "this file creates no constraint, index, trigger or function".
 *
 * The refusal was right about the shape and wrong about the file. A data migration can say what it
 * writes, and the workflow can check that number before and after. So the file carries one line:
 *
 *   -- proof: public.quran_khatmah_units >= 106
 *   -- proof: public.quran_khatmah_units >= 106 where plan_id = (select id from public.quran_khatmah_plans where slug = 'mushaf-khatmah-runs')
 *
 * Three decisions worth knowing before changing this:
 *
 *   1. `>=`, not `=`. These files are written to be re-runnable - the khatmah one ends in
 *      ON CONFLICT DO NOTHING - so a second apply writes nothing and an equality would fail a file
 *      that is exactly in the state it asks for. A floor is the statement that survives a re-run.
 *   2. The table is schema-qualified, always. A bare name resolves through search_path, and a count
 *      that silently measures a different table than the file writes to is worse than no count.
 *   3. One declaration per file. Two is ambiguous, and a proof with two answers has none.
 *
 * A file that creates no object and declares no proof is still refused: there is nothing to check,
 * and a run whose only evidence is a 200 is the thing this workflow exists to stop.
 */

import { readFileSync } from "node:fs";

const DECLARATION = /^\s*--\s*proof:\s*(.+?)\s*$/i;
const TABLE = /^([a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*)$/i;

/**
 * Read a migration's proof declaration.
 *
 * @param {string} source the migration file's text
 * @returns {{table: string, floor: number, where: string|null, line: string}|null} null when the
 *   file declares none
 * @throws when a declaration is present but cannot be read unambiguously
 */
export function parseProof(source) {
  const declarations = [];
  for (const line of String(source).split("\n")) {
    const match = DECLARATION.exec(line);
    if (match) declarations.push({ text: match[1], line: line.trim() });
  }

  if (declarations.length === 0) return null;
  if (declarations.length > 1) {
    throw new Error(
      `this file carries ${declarations.length} "-- proof:" lines. One declaration per file: a proof with two answers has none. Found: ${declarations
        .map((entry) => JSON.stringify(entry.line))
        .join(", ")}`,
    );
  }

  const [{ text, line }] = declarations;
  const whereIndex = text.search(/\s+where\s+/i);
  const head = whereIndex === -1 ? text : text.slice(0, whereIndex);
  const where = whereIndex === -1 ? null : text.slice(whereIndex).replace(/^\s+where\s+/i, "").trim();

  const shape = /^(\S+)\s*(>=|=|<=|<|>)\s*(\S+)$/.exec(head.trim());
  if (!shape) {
    throw new Error(
      `cannot read "${line}". The shape is: -- proof: <schema>.<table> >= <rows> [where <clause>]`,
    );
  }

  const [, table, operator, floorText] = shape;
  if (!TABLE.test(table)) {
    throw new Error(
      `"${table}" is not a schema-qualified table name. A bare name resolves through search_path, and a count that measures a different table than the file writes to is worse than no count. Write it as public.<table>.`,
    );
  }
  if (operator !== ">=") {
    throw new Error(
      `"${operator}" is not ">=". The count is a floor, not an equality: these files are re-runnable, and a second apply writes nothing.`,
    );
  }
  if (!/^\d+$/.test(floorText)) {
    throw new Error(`"${floorText}" is not a whole number of rows.`);
  }
  const floor = Number(floorText);
  if (!Number.isInteger(floor) || floor <= 0) {
    throw new Error(`"${floorText}" is not a positive whole number of rows.`);
  }
  if (where !== null && where.length === 0) {
    throw new Error(`"${line}" ends in "where" with no clause after it.`);
  }

  return { table, floor, where, line };
}

/**
 * The count this declaration asks for. One statement, one number.
 *
 * @param {{table: string, where: string|null}} proof
 * @returns {string}
 */
export function countSql(proof) {
  const where = proof.where ? ` where ${proof.where}` : "";
  return `select count(*)::text as n from ${proof.table}${where}`;
}

/**
 * Whether the count the catalog holds satisfies the declaration.
 *
 * @param {{floor: number}} proof
 * @param {number} before the count read before the file was applied
 * @param {number} after the count read after it
 * @returns {{ok: boolean, delta: number, message: string}}
 */
export function judgeProof(proof, before, after) {
  if (!Number.isInteger(before) || !Number.isInteger(after)) {
    return { ok: false, delta: 0, message: "the counts either side of the apply are not whole numbers, so nothing was proved" };
  }
  const delta = after - before;
  if (after < proof.floor) {
    return {
      ok: false,
      delta,
      message: `ASSERT FAILED: the table holds ${after} row(s) after the apply and the file declares at least ${proof.floor}. The file did not write what it says it writes.`,
    };
  }
  if (before >= proof.floor) {
    return {
      ok: true,
      delta,
      message: `the declaration already held before this run (${before} >= ${proof.floor}), so this apply wrote ${delta} row(s); the ledger row is what this run added`,
    };
  }
  return { ok: true, delta, message: `the table holds ${after} row(s), up from ${before}, and the file declares at least ${proof.floor}` };
}

function main(argv) {
  const [command, file, ...rest] = argv.slice(2);
  const usage = "usage: node scripts/migration-proof.mjs validate|sql <file> | judge <file> <before> <after>";

  if (!command || !file) {
    console.error(usage);
    process.exit(2);
  }

  let proof;
  try {
    proof = parseProof(readFileSync(file, "utf8"));
  } catch (error) {
    console.error(`REFUSED: ${error.message}`);
    process.exit(1);
  }

  if (command === "validate") {
    if (!proof) {
      console.log("no proof declared");
      process.exit(0);
    }
    console.log(`proof declared: ${proof.table} >= ${proof.floor}${proof.where ? ` where ${proof.where}` : ""}`);
    process.exit(0);
  }

  if (command === "sql") {
    if (proof) process.stdout.write(countSql(proof) + "\n");
    process.exit(0);
  }

  if (command === "judge") {
    if (!proof) {
      console.error("REFUSED: judge was asked to check a file that declares no proof");
      process.exit(1);
    }
    const [beforeText, afterText] = rest;
    // An empty count is not zero. The before-count is read by a curl into a file; a step that never
    // ran, or a response that carried nothing, hands this command an empty string, and Number("")
    // is 0 - which would read as "the table was empty and the file wrote all 106 rows". It would
    // pass, and it would be a lie. So an unreadable side is refused here, before any arithmetic.
    for (const [label, value] of [["before", beforeText], ["after", afterText]]) {
      if (value === undefined || String(value).trim() === "") {
        console.error(`REFUSED: the ${label}-count is empty. A count that was not read is not zero, and a run cannot prove an apply against a number it never had.`);
        process.exit(1);
      }
    }
    const verdict = judgeProof(proof, Number(beforeText), Number(afterText));
    if (verdict.ok) console.log(verdict.message);
    else console.error(verdict.message);
    process.exit(verdict.ok ? 0 : 1);
  }

  console.error(usage);
  process.exit(2);
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv);
