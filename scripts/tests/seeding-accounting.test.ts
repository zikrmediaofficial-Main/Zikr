/**
 * Four slots attempted, three films made, and the fourth left no trace: no request row and no
 * skip row. Nothing noticed until someone counted. This is the arithmetic that notices.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createSkipRecorder, describeSeedingAccountingGap, isSeedingInfrastructureFault } from "../../src/features/videos/services/seeding-accounting";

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
assert.ok(seeder.includes("createSkipRecorder(recordBranchSkip)"), "skips must be counted where they are recorded, by the recorder that cannot call itself");
const duplicateBlock = seeder.slice(seeder.indexOf("duplicateSlots += 1;"));
assert.ok(
  duplicateBlock.slice(0, 900).includes("await recordSkip({"),
  "a duplicate slot is a skip and must be recorded as one",
);


// A fault is not a decision. Recording skips through a database outage would satisfy the
// arithmetic and present a run that made nothing as a run that accounted for everything.
assert.equal(isSeedingInfrastructureFault(new Error("canceling statement due to statement timeout")), true);
assert.equal(isSeedingInfrastructureFault(new Error('Supabase REST 500: {"code":"57014"}')), true);
assert.equal(isSeedingInfrastructureFault(new Error("fetch failed")), true);
assert.equal(isSeedingInfrastructureFault(new Error("connect ECONNREFUSED 10.0.0.1:443")), true);
const abort = new Error("aborted"); abort.name = "AbortError";
assert.equal(isSeedingInfrastructureFault(abort), true);
// These are decisions: the subject is unusable today, the batch should keep going.
assert.equal(isSeedingInfrastructureFault(new Error("No verified story sources are available.")), false);
assert.equal(isSeedingInfrastructureFault(new Error("Reminder pool exhausted (6 texts all used)")), false);
assert.equal(isSeedingInfrastructureFault(new Error("Generated kids story failed editorial contract: x")), false);

// The loop catches per branch, re-throws a fault, records a decision and carries on.
assert.ok(seeder.includes("isSeedingInfrastructureFault(error)) throw error"), "a fault must stop the run");
assert.ok(seeder.includes("} catch (error) {"), "each branch must be caught");
assert.ok(seeder.includes("branchKey"), "a caught branch must name itself in the skip it records");


// THE TEST THAT WOULD HAVE CAUGHT IT: call the thing. A wrapper that recursed returned nothing but
// a dead stack, and no source assertion sees that as clearly as an invocation does.
async function checkTheRecorder() {
  const recorded: string[] = [];
  const recorder = createSkipRecorder<string>(async (reason) => { recorded.push(reason); });
  await recorder.recordSkip("duplicate automation key");
  await recorder.recordSkip("pool exhausted");
  assert.deepEqual(recorded, ["duplicate automation key", "pool exhausted"], "every skip reaches the recorder");
  assert.equal(recorder.skipped(), 2, "and is counted exactly once");

  // And the worker must use that recorder rather than hand-rolling a counter.
  const seeder = readFileSync(join(process.cwd(), "scripts/jobs/template-video-automation.ts"), "utf8");
  assert.ok(seeder.includes("createSkipRecorder(recordBranchSkip)"), "the worker builds its counter around the recorder");
  assert.equal(/const recordSkip = async[\s\S]{0,200}recordSkip\(/.test(seeder), false, "a wrapper that calls itself is an infinite recursion");
}

checkTheRecorder().then(() => {
  console.log("seeding-accounting: all checks passed");
}).catch((error) => {
  console.error(error);
  process.exit(1);
});
