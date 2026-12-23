// The contrast reference used to be recaptured by the deploy's own `baseline` job
// (`needs: [freshness, deploy]`, `if: always() && ...`), which ran even when the deploy
// failed. That shape is gone on purpose: the deploy no longer sweeps a fixed set, so it
// must not publish a reference either — a regression deployed at 06:30 could otherwise be
// captured as the new reference minutes later and judge itself green. The schedule owns
// the reference now, and only moves it forward on a clean measurement.
//
// What must still hold:
//   1. The deploy workflow carries no baseline-capture job of its own.
//   2. The scheduled sweep captures the reference only after its own sweep succeeded,
//      on the daily fire (or an explicit dispatch), never from a sweep that never gated.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const deploy = readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8");
assert.ok(!deploy.includes("    needs: [freshness, deploy]"), "the deploy must not recapture the contrast reference from the build it just shipped");
assert.ok(!/^  baseline:$/m.test(deploy), "the deploy workflow must not grow a baseline job back");

const schedule = readFileSync(".github/workflows/deployed-contrast-schedule.yml", "utf8");
const at = schedule.indexOf("    needs: sweep");
assert.ok(at > 0, "the scheduled baseline capture must still follow its sweep");
const job = schedule.slice(at, at + 900);

assert.match(
  job,
  /^ {4}if: needs\.sweep\.result == 'success' && \(github\.event\.schedule == '43 2 \* \* \*' \|\| inputs\.baseline == true\)$/m,
  "the reference may only move after a green sweep, on the daily fire or an explicit dispatch",
);
assert.ok(!/if: always\(\)/.test(job), "the scheduled baseline capture must not run unconditionally after a failed sweep");
