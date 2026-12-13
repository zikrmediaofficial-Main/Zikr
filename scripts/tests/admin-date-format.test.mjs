import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

// A date formatted with the runtime's own timezone renders one string on the server (UTC) and
// another in the browser, and React reports a hydration mismatch (#418/#419). The admin formats
// through one helper that pins the zone so both sides agree.
const converted = [
  "src/app/(ar)/admin/audit/page.tsx",
  "src/app/(ar)/admin/reminders/page.tsx",
  "src/app/(ar)/admin/release/page.tsx",
  "src/app/(ar)/admin/audio/adhan/page.tsx",
  "src/app/(ar)/admin/automation/page.tsx",
  "src/app/(ar)/admin/video/page.tsx",
];

test("the helper pins the project timezone", () => {
  const source = readFileSync("src/features/admin/lib/format-date.ts", "utf8");
  assert.match(source, /timeZone: ADMIN_TIME_ZONE/);
  assert.match(source, /Africa\/Cairo/);
});

for (const file of converted) {
  test(`${file} formats dates through the helper`, () => {
    const source = readFileSync(file, "utf8");
    assert.match(source, /from "@\/features\/admin\/lib\/format-date"/, "imports the helper");
    assert.doesNotMatch(
      source,
      /new Date\([^)]*\)\.toLocale(Date|Time)?String\(/,
      "no date is formatted in the runtime's own zone",
    );
  });
}
