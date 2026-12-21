import assert from "node:assert/strict";
import test from "node:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import { join } from "node:path";

// A date formatted with the runtime's own timezone renders one string on the server (UTC) and
// another in the browser, and React reports a hydration mismatch (#418/#419). The admin formats
// through one helper that pins the zone, so both sides agree and the reader sees the project's
// time. The scan is over the source, not a list, because a hand-kept list of files drifts.
const roots = ["src/app/(ar)/admin", "src/features/admin"];
const offenders = [];
const walk = (dir) => {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) { walk(path); continue; }
    if (!/\.tsx?$/.test(path)) continue;
    if (path.includes("lib/format-date.ts")) continue;
    const source = readFileSync(path, "utf8");
    if (/new Date\([^)]*\)\.toLocale(Date|Time)?String\(/.test(source)) offenders.push(path);
  }
};
for (const root of roots) walk(root);
assert.deepEqual(offenders, [], "date formatted in the runtime's own zone: " + offenders.join(", "));

test("the helper pins the project timezone", () => {
  const source = stripComments(stripComments(readFileSync("src/features/admin/lib/format-date.ts", "utf8")));
  assert.match(source, /timeZone: ADMIN_TIME_ZONE/);
  assert.match(source, /Africa\/Cairo/);
});
