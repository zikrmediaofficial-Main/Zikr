import assert from "node:assert/strict";
import { isCompetitionVisible } from "../../src/lib/content/competitions.ts";

const base = { id: "1", slug: "t", title: "t", description: null, prize: null, rules: null, imageUrl: null };
const now = new Date("2026-12-05T12:00:00Z");

const cases = [
  ["draft never shows", { ...base, published: false, starts_at: "2026-12-01T00:00:00Z", ends_at: null }, false],
  ["scheduled in the future", { ...base, published: true, starts_at: "2026-12-06T00:00:00Z", ends_at: null }, false],
  ["live now", { ...base, published: true, starts_at: "2026-12-01T00:00:00Z", ends_at: "2026-12-10T00:00:00Z" }, true],
  ["exactly at the start", { ...base, published: true, starts_at: "2026-12-05T12:00:00Z", ends_at: null }, true],
  ["exactly at the end", { ...base, published: true, starts_at: "2026-12-01T00:00:00Z", ends_at: "2026-12-05T12:00:00Z" }, false],
  ["ended yesterday", { ...base, published: true, starts_at: "2026-11-01T00:00:00Z", ends_at: "2026-12-04T00:00:00Z" }, false],
  ["no dates but published", { ...base, published: true, starts_at: null, ends_at: null }, true],
  ["broken date", { ...base, published: true, starts_at: "not-a-date", ends_at: null }, false],
];

let failed = 0;
for (const [name, competition, expected] of cases) {
  try {
    assert.equal(isCompetitionVisible(competition, now), expected, name);
    console.log(`ok   ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL ${name}: ${error.message}`);
  }
}
console.log(failed === 0 ? `\n${cases.length}/${cases.length} passed` : `\n${failed} failed`);
process.exitCode = failed ? 1 : 0;
