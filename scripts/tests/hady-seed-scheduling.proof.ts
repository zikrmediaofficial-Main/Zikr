/**
 * The هادي weekly seed, exercised on the dates it will actually meet.
 *
 * A schedule that fires once a week cannot be proved by reading it, and the defect this proves away
 * was exactly a call that never happened: the seed sat behind `!seriesProgramEnabled`, so it was
 * skipped whenever the daily programme was running - which is always. The proof therefore has to
 * call the real function and watch what it does with a Thursday and with a Friday.
 *
 * It runs in dry-run (VIDEO_AUTOMATION_DRY_RUN=true), which is the function's own branch: it resolves
 * the episode, the source and the gate, prints the automation key it planned, and writes nothing. So
 * this can run against production credentials without seeding an episode early.
 */
import { seedWeeklyHadyEpisodeRequest } from "../jobs/template-video-automation";

const cases = [
  { label: "Thursday 24 December 2026 (the season's first episode)", when: new Date("2026-12-24T09:17:00Z"), expectSeeded: true },
  { label: "Thursday 31 December 2026 (week 2)", when: new Date("2026-12-31T09:17:00Z"), expectSeeded: true },
  { label: "Friday 25 December 2026 (not a Thursday)", when: new Date("2026-12-25T09:17:00Z"), expectSeeded: false },
];

let failed = 0;
for (const item of cases) {
  const created = await seedWeeklyHadyEpisodeRequest(item.when);
  const seeded = created === 1;
  const ok = seeded === item.expectSeeded;
  console.log(`${ok ? "ok  " : "FAIL"} ${item.label}: created=${created} expected ${item.expectSeeded ? "1" : "0"}`);
  if (!ok) failed += 1;
}
console.log(failed === 0 ? "hady-seed-scheduling: OK" : `hady-seed-scheduling: ${failed} case(s) failed`);
process.exit(failed === 0 ? 0 : 1);
