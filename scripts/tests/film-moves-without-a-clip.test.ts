import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  PROCEDURAL_MOTION_ASSETS,
  proceduralGrainFilter,
  proceduralMotionChain,
  proceduralMotionPlan,
} from "../../src/features/videos/services/procedural-motion";
import { measureFilmMotion } from "../../src/features/videos/services/film-motion";

// The owner asked for films that move like the cartoons. The factory's movement used to come from a
// generated clip, and when the free GPU budget for the day was spent the render fell back to a held card
// and refused itself: "none of its 93 seconds moves 15% of pixels". So the renderer has to move a still
// plate on its own, and the only honest proof is the gate's own measurement on a rendered film.

// ---- the plan is deterministic and inside its bounds ------------------------------------------------
const plan = proceduralMotionPlan({ seed: "film-a", durationSeconds: 93, closingCardStartSeconds: 89 });
assert.deepEqual(proceduralMotionPlan({ seed: "film-a", durationSeconds: 93, closingCardStartSeconds: 89 }), plan, "one film always moves the same way");
const other = proceduralMotionPlan({ seed: "film-b", durationSeconds: 93, closingCardStartSeconds: 89 });
assert.notDeepEqual(other, plan, "two films do not move identically");
for (const band of [plan.warm, plan.cool]) {
  assert.ok(band.periodSeconds >= 9 && band.periodSeconds <= 21, `period in range: ${band.periodSeconds}`);
  assert.ok(band.amplitudeFraction > 0.4 && band.amplitudeFraction < 0.8, "the band travels most of the frame");
  assert.ok(band.phaseFraction >= 0 && band.phaseFraction <= 1);
}
assert.ok(plan.cool.periodSeconds > plan.warm.periodSeconds, "the two bands never settle into step");
assert.equal(plan.fadeOutAtSeconds, 87.5, "the bands fade out before the closing card, not across it");
assert.equal(proceduralMotionPlan({ seed: "x", durationSeconds: 3, closingCardStartSeconds: 1 }).fadeOutAtSeconds, null, "a film too short to fade keeps its light");

// ---- the chain draws both bands over the camera's picture ------------------------------------------
const chain = proceduralMotionChain(plan, { firstInputIndex: 4, width: 1080, height: 1920, pictureLabel: "shot" });
assert.equal(chain.segments.length, 4);
assert.match(chain.segments[0], /^\[4:v\]scale=\d+:2400,format=rgba,fade=t=out:st=87\.50:d=1\.5:alpha=1\[warm\]$/);
assert.match(chain.segments[1], /^\[5:v\]scale=\d+:2400,format=rgba,fade=t=out.*\[cool\]$/);
assert.match(chain.segments[2], /^\[shot\]\[warm\]overlay=x='.*':y=-230:format=auto\[lit\]$/);
assert.match(chain.segments[3], /^\[lit\]\[cool\]overlay=x='.*':y=-230:format=auto\[pic\]$/);
assert.equal(chain.outputLabel, "pic");
assert.match(proceduralGrainFilter(plan), /^noise=alls=\d+:allf=t\+u$/);

// ---- the assets exist, because the renderer refuses without them ------------------------------------
for (const asset of Object.values(PROCEDURAL_MOTION_ASSETS)) {
  assert.ok(existsSync(asset), `the light layer must be committed: ${asset}`);
}

// ---- a rendered film with no clip clears the gate ---------------------------------------------------
// A deliberately smooth plate: a gradient pushed slowly changes almost no pixel by more than the gate's
// threshold, which is why a camera move alone cannot carry a film. This is the worst case, not the best.
const dir = mkdtempSync(join(tmpdir(), "zikr-motion-"));
const output = join(dir, "smooth.mp4");
const width = 540;
const height = 960;
const duration = 20;
try {
  const camera =
    "zoompan=z='1+0.07*abs(sin(PI*on/600))':x='(iw-iw/zoom)*(0.5+0.22*sin(PI*on/600))':y='(ih-ih/zoom)*0.5':d=1:s=" +
    width + "x" + height + ":fps=30";
  const light = proceduralMotionChain(plan, { firstInputIndex: 1, width, height, pictureLabel: "shot" });
  const graph =
    `[0:v]fps=30,scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,${camera},${proceduralGrainFilter(plan)}[shot];` +
    light.segments.join(";") + ";" +
    `[pic]format=yuv420p[v]`;
  execFileSync("ffmpeg", [
    "-v", "error", "-y",
    "-f", "lavfi", "-i", `gradients=s=${width}x${height}:c0=0x0b1a2a:c1=0x16324a:d=1`,
    "-loop", "1", "-i", PROCEDURAL_MOTION_ASSETS.warm,
    "-loop", "1", "-i", PROCEDURAL_MOTION_ASSETS.cool,
    "-filter_complex", graph,
    "-map", "[v]", "-t", String(duration),
    "-c:v", "libx264", "-crf", "23", "-pix_fmt", "yuv420p",
    output,
  ], { stdio: "pipe" });

  const verdict = measureFilmMotion(output, duration);
  assert.equal(verdict.ok, true, verdict.ok ? "" : `the gate refused a film with no clip: ${verdict.reason}`);
  // Not just "passes": most of the film has to move. A film that scrapes over the floor on two seconds and
  // holds still for thirteen is the defect the owner described, measured honestly.
  assert.ok(
    verdict.runs.movingSeconds >= Math.floor(verdict.runs.totalSeconds * 0.6),
    `most seconds should move: ${verdict.runs.movingSeconds} of ${verdict.runs.totalSeconds}`,
  );
  assert.ok(verdict.runs.longestStillSeconds <= 4, `no long hold: ${verdict.runs.longestStillSeconds}s`);
  console.log(
    `film-moves-without-a-clip: ok (a smooth plate with no clip moves ${verdict.runs.movingSeconds}/${verdict.runs.totalSeconds} seconds, longest still ${verdict.runs.longestStillSeconds}s)`,
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
