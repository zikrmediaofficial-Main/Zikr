import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import { resolve } from "node:path";
import {
  PURGE_LEASE_MINUTES,
  describePurgeLease,
  purgeLeaseAgeAr,
  purgeLeaseBlocksGeneration,
  purgeLeaseLineAr,
  purgeLeaseStateAr,
  readPurgeLease,
} from "../../src/features/videos/services/video-purge-lease";

// A fixed clock, so the ages below are arithmetic and not a race with the wall clock.
const NOW = Date.parse("2026-12-16T18:00:00.000Z");
const minutesAgo = (m: number) => new Date(NOW - m * 60_000).toISOString();

// 1. Absent and explicitly released rows are clear.
assert.equal(readPurgeLease([], NOW).state, "clear", "an absent row is no lease");
assert.equal(readPurgeLease([{ value: false }], NOW).state, "clear", "value false is a released lease");
assert.equal(readPurgeLease([{ value: "false" }], NOW).state, "clear", "the legacy string false is released too");
assert.equal(purgeLeaseBlocksGeneration(readPurgeLease([], NOW)), false, "a clear lease never blocks");

// 2. A held lease carries its age.
const held = readPurgeLease([{ value: true, updated_at: minutesAgo(5) }], NOW);
assert.equal(held.state, "active");
assert.equal(held.ageMinutes, 5, "the age comes from updated_at, not from the moment of the read");
assert.equal(purgeLeaseBlocksGeneration(held), true, "an unexpired lease blocks generation");

// 3. The boundary is the limit itself, not one minute either side of it.
assert.equal(readPurgeLease([{ value: true, updated_at: minutesAgo(PURGE_LEASE_MINUTES) }], NOW).state, "active",
  "a lease exactly at the limit is still held");
const expired = readPurgeLease([{ value: true, updated_at: minutesAgo(PURGE_LEASE_MINUTES + 1) }], NOW);
assert.equal(expired.state, "expired", "one minute past the limit is expired");
assert.equal(purgeLeaseBlocksGeneration(expired), false,
  "an expired lease must not block: the old boolean held a crashed purge against the pipeline for ever");
assert.match(describePurgeLease(expired), new RegExp(String(PURGE_LEASE_MINUTES + 1)), "the log line states the age it replaced");
assert.match(describePurgeLease(held), /5 min old/, "an active lease logs its age too");

// 4. On, but undated: unreadable, which still fails closed. "Cannot tell" is not "free".
for (const row of [{ value: true }, { value: true, updated_at: "not-a-date" }, { value: true, updated_at: null }]) {
  const lease = readPurgeLease([row], NOW);
  assert.equal(lease.state, "unreadable", `an on row without a usable timestamp is unreadable: ${JSON.stringify(row)}`);
  assert.equal(lease.ageMinutes, null);
  assert.equal(purgeLeaseBlocksGeneration(lease), true, "an undatable lock still fails closed");
}

// 5. Malformed payloads are unreadable, never "no lock" - the same rule the boolean helper had.
const malformed: unknown[] = [
  undefined, null, {}, { value: false }, [{ value: false }, { value: false }], [{ value: true }, { value: true }],
  [null], [{}], [{ value: null }], "false", 0, [[{ value: false }]],
];
for (const payload of malformed) {
  const lease = readPurgeLease(payload, NOW);
  assert.equal(lease.state, "unreadable", `malformed payload must be unreadable, not clear: ${JSON.stringify(payload)}`);
  assert.equal(purgeLeaseBlocksGeneration(lease), true, "a malformed payload must fail closed");
}
assert.match(describePurgeLease(readPurgeLease(undefined, NOW)), /unreadable/, "the log line names a read failure as a read failure");

// 6. A clock skew that puts the row in the future reads as age zero, not as a negative age.
const future = readPurgeLease([{ value: true, updated_at: new Date(NOW + 90_000).toISOString() }], NOW);
assert.equal(future.state, "active");
assert.equal(future.ageMinutes, 0, "a future timestamp clamps to zero rather than producing a negative age");

// 7. The source contracts: every reader uses the lease, and the purge route takes over an expired one.
const read = (p: string) => stripComments(readFileSync(resolve(process.cwd(), p), "utf8"));
const actions = read("src/app/(ar)/admin/system-actions.ts");
assert.match(actions, /const lease = readPurgeLease\(purgeRows\)/,
  "the automation switch must read the lock as a dated lease");
assert.match(actions, /if \(purgeLeaseBlocksGeneration\(lease\)\)/,
  "the automation switch must refuse on an unexpired or unreadable lease only, so an expired lock cannot block the control that repairs it");
assert.ok(!actions.includes("isVideoPurgeLockResponseActive"),
  "the switch must not fall back to the undated boolean reading");

for (const worker of ["scripts/jobs/content-publishing.ts", "scripts/jobs/social-publishing.ts", "scripts/run-background-jobs.ts", "scripts/jobs/template-video-automation.ts"]) {
  const source = read(worker);
  assert.match(source, /readPurgeLease\(/, `${worker} must read the purge lock as a lease`);
  assert.match(source, /purgeLeaseBlocksGeneration\(lease\)/, `${worker} must block on the lease state, not the raw value`);
  assert.ok(!source.includes("isVideoPurgeLockResponseActive("), `${worker} must not keep the undated boolean read`);
}

const purgeRoute = read("src/app/api/admin/video-purge/route.ts");
assert.match(purgeRoute, /const lease = readPurgeLease\(held\)/,
  "the purge route must date the lease it could not acquire");
assert.match(purgeRoute, /took over an expired purge lease/,
  "taking over an expired lease must be logged with the age it replaced");
assert.match(purgeRoute, /value=eq\.true&updated_at=eq\.\$\{encodeURIComponent\(previousUpdatedAt\)\}/,
  "the takeover must compare-and-set the exact row version it observed, so a live holder keeps its lease");
assert.match(purgeRoute, /lockState: lock\.state/,
  "the 409 body must carry which lock state refused the purge");

// 8. The control centre prints the lock and its age, and prints nothing at all when the lock is clear.
assert.equal(purgeLeaseLineAr(readPurgeLease([], NOW)), null, "a clear lease prints no line at all");
assert.equal(purgeLeaseLineAr(readPurgeLease([{ value: false }], NOW)), null, "a released lease prints no line either");

const heldLine = purgeLeaseLineAr(held) ?? "";
assert.match(heldLine, /ممسوك منذ 5 دقيقة/, "a held lease prints how long it has been held");
assert.match(heldLine, new RegExp(String(PURGE_LEASE_MINUTES)), "the held line states the limit it will expire at");
assert.match(heldLine, /يمنع التوليد/, "a held lease says what it is stopping");

const expiredLine = purgeLeaseLineAr(expired) ?? "";
assert.match(expiredLine, /تجاوز مهلته/, "an expired lease says so");
assert.match(expiredLine, /لا يمنع التوليد/, "an expired lease says it is not blocking, so a person does not go hunting for a lock that is not holding");
assert.equal(purgeLeaseStateAr(expired), "انتهت مهلته");
assert.equal(purgeLeaseStateAr(held), "مقفول", "his word for a held lock, the same one the switches use");
const unreadableLine = purgeLeaseLineAr(readPurgeLease(undefined, NOW)) ?? "";
assert.match(unreadableLine, /غير مضبوط/, "an unreadable lease reads as unset, not as clear");
assert.equal(purgeLeaseStateAr(readPurgeLease(undefined, NOW)), "غير مضبوط");

// The age is stated in the unit a person thinks in, not in raw minutes.
assert.equal(purgeLeaseAgeAr(0), "0 دقيقة");
assert.equal(purgeLeaseAgeAr(59), "59 دقيقة");
assert.equal(purgeLeaseAgeAr(60), "1 ساعة", "a round hour does not say «1 ساعة و0 دقيقة»");
assert.equal(purgeLeaseAgeAr(61), "1 ساعة و1 دقيقة");
assert.equal(purgeLeaseAgeAr(1085), "18 ساعة و5 دقيقة", "seventeen hours of silence reads as hours, not as 1085 minutes");

// 9. The page reads the lock from the settings it already loads, and shows it above the switches it can block.
const centre = read("src/features/admin/video-control/control-centre.ts");
assert.match(centre, /select\("key,value,updated_at,description"\)/, "the control centre must read the lock's timestamp, or it cannot date it");
assert.match(centre, /"video_purge_in_progress",/, "the control centre must read the purge lock itself");
assert.match(centre, /purgeLease = \{ state: "ok", value: readPurgeLease\(leaseRows\) \}/, "the lock must be read as a lease, not as a boolean");
assert.match(
  centre,
  /const \[settingsRead, versionsRead, slotsRead, queueRead\] = await Promise\.all\(\[/,
  "the page's four reads stay four: the lock rides the settings read instead of adding a fifth",
);

const centrePage = read("src/app/(ar)/admin/video/control-centre/page.tsx");
assert.match(centrePage, /<PurgeLeaseNote section=\{snapshot\.purgeLease\} \/>/, "the page must render the lease note");
assert.match(centrePage, /if \(!line\) return null;/, "the note must render nothing when the lease is clear");
assert.ok(
  centrePage.indexOf("<PurgeLeaseNote") < centrePage.indexOf("{snapshot.switches.state === \"ok\" ? ("),
  "the lease note must sit above the switches, because it is the reason one of them may refuse",
);

console.log("video-purge-lease tests passed");
