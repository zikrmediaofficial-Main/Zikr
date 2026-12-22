import assert from "node:assert/strict";
import { isoFromPostgresTimestamp, toPostgresArray } from "../../src/lib/queue-pg/values";

// The Postgres path reads a row version and writes it straight back: the claim is
// `id=eq.X&status=eq.S&updated_at=eq.<what I read>`, and the lease fence and the verdict store work
// the same way. Both of these helpers exist because that round-trip broke in the first proof run
// that had work to do, and it broke silently.

// 1. Microseconds. Postgres timestamptz keeps six fractional digits; a JS Date keeps three. Parsing
// into a Date turns 03:27:18.564372 into 03:27:18.564, and the claim then matches no row. Against
// the live database on 2026-12-20 that was 132 of 132 rows: the truncated string matched 0 rows, the
// full string matched 1.
assert.equal(
  isoFromPostgresTimestamp("2026-12-20 03:27:18.564372+00"),
  "2026-12-20T03:27:18.564372+00:00",
);
assert.equal(
  isoFromPostgresTimestamp("2026-12-20 03:27:18.564372+05:30"),
  "2026-12-20T03:27:18.564372+05:30",
);
assert.equal(isoFromPostgresTimestamp("2026-12-20 03:27:18+00"), "2026-12-20T03:27:18.000000+00:00");
assert.equal(isoFromPostgresTimestamp("2026-12-20 03:27:18.5Z"), "2026-12-20T03:27:18.500000Z");
// A value that is not a timestamp is handed back untouched rather than mangled.
assert.equal(isoFromPostgresTimestamp("not a timestamp"), "not a timestamp");

// The precision the claim needs survives a Date round-trip through parse: a caller that does
// Date.parse on the value still gets the same instant, and re-emitting the string is lossless
// because the string is what is compared.
const claimValue = isoFromPostgresTimestamp("2026-12-20 03:27:18.564372+00");
assert.equal(Number.isFinite(Date.parse(claimValue)), true);
assert.equal(claimValue.endsWith("564372+00:00"), true);

// 2. text[]. A JSON array text sent to a Postgres array column is `malformed array literal: "[]"`.
// That is how every skipped-branch record was lost: the writer logs a warning and carries on, so the
// skip table stayed empty while the worker skipped four slots a day.
assert.deepEqual(toPostgresArray("[]"), []);
assert.deepEqual(toPostgresArray('["a","b"]'), ["a", "b"]);
assert.deepEqual(toPostgresArray(["a", "b"]), ["a", "b"]);
assert.deepEqual(toPostgresArray(""), []);
// Already a Postgres literal: leave it alone rather than double-encode it.
assert.equal(toPostgresArray("{a,b}"), "{a,b}");
// null stays null: `video_url=is.null` style columns must not become [].
assert.equal(toPostgresArray(null), null);

console.log("queue-pg values: timestamp precision and array literals OK");
