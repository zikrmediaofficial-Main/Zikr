/**
 * Four slots attempted, three films made, and the fourth left no trace: no request row and no
 * skip row. Nothing noticed until someone counted. This is the arithmetic that notices.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describeSeedingAccountingGap } from "../../src/features/videos/services/seeding-accounting";

// The 2026-12-19 morning: four attempted, three requests, no skip recorded anywhere.
const morning = describeSeedingAccountingGap({ attempted: 4, requests: 3, skips: 0 });
assert.ok(morning, "a short batch must not pass silently");
assert.ok(morning!.includes("4 slot(s) attempted"), morning!);
assert.ok(morning!.includes("3 request(s)"), morning!);
assert.ok(morning!.includes("0 skip(s)"), morning!);
assert.ok(morning!.includes("1 slot(s) ended without a request and without a reason"), morning!);

// A slot that was skipped and said why is accounted for, not a hole.
assert.equal(describeSeedingAccountingGap({ attempted: 4, requests: 3, skips: 1 }), null);
assert.equal(describeSeedingAccountingGap({ attempted: 4, requests: 4, skips: 0 }), null);
assert.equal(describeSeedingAccountingGap({ attempted: 0, requests: 0, skips: 0 }), null);

// More rows than attempts is its own bug, and it is reported as one rather than as a negative gap.
const over = describeSeedingAccountingGap({ attempted: 2, requests: 3, skips: 0 });
assert.ok(over, "more rows than attempts must be refused");
assert.ok(over!.includes("3 request(s)"), over!);

// Junk does not crash the check.
assert.equal(describeSeedingAccountingGap({ attempted: Number.NaN, requests: 0, skips: 0 }), null);

// The seeder must use it, and the paths that used to vanish must now record a reason.
const source = readFileSync(join(process.cwd(), "scripts/jobs/template-video-automation.ts"), "utf8");
const start = source.indexOf("export async function seedAutomatedVideoRequests(");
assert.ok(start > 0);
const seeder = source.slice(start);
assert.ok(seeder.includes("describeSeedingAccountingGap({"), "the seeder must assert its own arithmetic");
assert.ok(seeder.includes("throw new Error(accountingGap)"), "the assertion must fail the run, not warn");
assert.ok(seeder.includes("const recordSkip = async"), "skips must be counted where they are recorded");
const duplicateBlock = seeder.slice(seeder.indexOf("duplicateSlots += 1;"));
assert.ok(
  duplicateBlock.slice(0, 900).includes("await recordSkip({"),
  "a duplicate slot is a skip and must be recorded as one",
);

console.log("seeding-accounting: all checks passed");
