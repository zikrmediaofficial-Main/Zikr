import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { missingSecretNames, sanitizeProviderError, summarizeProviderHealth } from "../../src/features/videos/services/provider-health";

const rows = [
  { provider: "hf_wan", status: "completed", render_duration_ms: 20000, updated_at: "2026-11-28T10:00:00Z" },
  { provider: "hf_wan", status: "failed", error_message: "timeout at https://x.hf.space/run token=abcdef123456789", updated_at: "2026-11-28T11:00:00Z" },
  { provider: "hf_wan", status: "processing", updated_at: "2026-11-28T11:30:00Z" },
  { provider: null, status: "completed", render_duration_ms: 4000, updated_at: "2026-11-28T09:00:00Z" },
];
const out = summarizeProviderHealth(rows);
const wan = out.find((p) => p.provider === "hf_wan")!;
assert.equal(wan.total, 3);
assert.equal(wan.successRate, 50);
assert.equal(wan.avgDurationSec, 20);
assert.equal(wan.lastSuccessAt, "2026-11-28T10:00:00Z");
assert.equal(wan.lastFailureAt, "2026-11-28T11:00:00Z");
assert.ok(!wan.lastError!.includes("abcdef123456789"));
assert.ok(!wan.lastError!.includes("hf.space"));
assert.equal(out.find((p) => p.provider === "template")!.successRate, 100);
assert.equal(sanitizeProviderError(null), null);
assert.deepEqual(missingSecretNames({ A: "x", B: " " }, ["A", "B", "C"]), ["B", "C"]);
// The admin provider list must report the worker's real state. It used to read the Vercel
// environment, which made every worker provider look stopped while Hugging Face providers were
// producing videos (owner screenshots 47283972/47283973). It then read WORKER_VIDEO_FLAGS, a
// hard-coded mirror of the workflow, which is how it came to report hf_wan as enabled while the
// router had no entry for it. It now reads what the worker reported on its last run.
const section = readFileSync("src/features/videos/components/provider-health-section.tsx", "utf8");
assert.match(section, /import \{ readWorkerReportedFlags \} from "@\/features\/videos\/providers\/worker-reported-flags";/);
assert.ok(
  !section.includes("WORKER_VIDEO_FLAGS"),
  "the health list must read the worker's own report, not a checked-in mirror that can disagree with the router",
);
assert.match(section, /const flags = await readWorkerReportedFlags\(\)/);
assert.match(section, /hf_wan: flags\.aiEnabled && flags\.hfWanEnabled/);
assert.match(section, /clip_library: flags\.clipLibraryEnabled/);
assert.ok(!/clip_library: engine\.clipLibraryEnabled/.test(section), "the site environment must not decide clip-library availability");
assert.match(section, /الهدف اليومي الحالي للعامل: \{flags\.dailyLimit\}/);
assert.ok(!/engine\.dailyLimit/.test(section), "the admin dashboard must not show the Vercel daily limit as the worker limit");
assert.ok(!/hf_wan: engine\.hfWanEnabled/.test(section), "the site environment must not decide provider availability");
assert.ok(
  section.includes("flags.ageMinutes") && section.includes("لم يبلّغ العامل بعد"),
  "a worker that has never reported must be said out loud rather than papered over with the mirror",
);
console.log("provider-health tests passed");
