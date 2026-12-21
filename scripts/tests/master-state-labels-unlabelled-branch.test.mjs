/**
 * The assertion's failing branch, exercised with a fixture.
 *
 * The nightly check reports clean against production today, which means its failure has never run
 * there. A check whose failing path nobody has seen is a check whose behaviour is unknown, so this
 * feeds `main` a stubbed database - one row with a state, one with none, one with an empty string -
 * and asserts it exits 1 and names the two that carry nothing. No database, no live write.
 */
import assert from "node:assert/strict";
import { findUnlabelled, main } from "../jobs/assert-master-state-labels.mjs";

// The filter itself: a missing key, a null, and an empty string are all "unlabelled"; a state is not.
const rows = [
  { id: "a", masterState: "gone" },
  { id: "b", masterState: "alive" },
  { id: "c" },
  { id: "d", masterState: null },
  { id: "e", masterState: "   " },
];
assert.deepEqual(
  findUnlabelled(rows).map((row) => row.id),
  ["c", "d", "e"],
  "a row with no state, a null state or a blank state is unlabelled; one with a state is not",
);

// The whole script against a stubbed REST layer: every table answers with the fixture above, so the
// unlabelled branch has to fire for each of them.
const calls = [];
globalThis.fetch = async (url) => {
  calls.push(String(url));
  return {
    ok: true,
    status: 200,
    json: async () => rows.map((row) => ({ ...row })),
    text: async () => "",
  };
};

const errors = [];
const fakeLog = { error: (line) => errors.push(String(line)), log: () => {} };
const code = await main({ SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "test" }, fakeLog);

assert.equal(code, 1, "unlabelled rows must make the check exit non-zero");
assert.equal(calls.length, 4, "it must look at all four columns");
const named = errors.filter((line) => line.includes("carry no"));
assert.equal(named.length, 4, "each column with unlabelled rows is named");
for (const id of ["c", "d", "e"]) {
  assert.ok(errors.some((line) => line.includes(id)), `the failing row ${id} must be named in the output`);
}

// And the clean case, through the same code path: no unlabelled rows, exit 0.
globalThis.fetch = async () => ({
  ok: true,
  status: 200,
  json: async () => [{ id: "a", masterState: "gone" }],
  text: async () => "",
});
assert.equal(await main({ SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "test" }, fakeLog), 0, "a clean read exits 0");

// A read that fails must not report clean.
globalThis.fetch = async () => ({ ok: false, status: 401, json: async () => [], text: async () => "nope" });
assert.equal(await main({ SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "bad" }, fakeLog), 1, "an unreadable table exits non-zero");

console.log("master-state-labels-unlabelled-branch: the failing branch names the rows and exits 1, the clean branch exits 0, and an unreadable table does not pass");
