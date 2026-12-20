/**
 * With the look on, the caption sits where the look says it does - measured from the pixels.
 *
 * The defect this closes ran for nine hours: the full-frame look was on by default, its motion half
 * applied and was measured at 85% of frames changing, and its caption half never applied because the
 * verse events carried an explicit `\an5\pos(...)`. A style said "bottom margin 8.5%", the event said
 * "centre", and the event wins. Nothing compared the two, so the film shipped with the picture the look
 * promised and the caption of the look before it.
 *
 * A switch is proved by what it changes and convicted by what it leaves alone. So this renders a frame
 * through the real makeAss and reads the caption's position off the image, then asserts it against the
 * look's own constant. Reading the ASS text would only prove the string was written; the pixels prove
 * where the words landed.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { makeAss } from "../jobs/template-video-automation";
import { resolveVideoComposition } from "../../src/features/videos/services/video-composition";
import { fullFrameCaptionMargin, lookForFilmShape } from "../../src/features/videos/services/full-frame-look";

const WIDTH = 1080;
const HEIGHT = 1920;
/** The fixture film's length. Twelve seconds of a vertical film is a Short, so it is drawn in the clip band. */
const DURATION_SECONDS = 12;
const OUT = process.env.CAPTION_POSITION_DIR || "/tmp/caption-position-check";

/**
 * ffmpeg is what reads the pixels, and a missing binary used to surface as a spawnSync stack that
 * said nothing about what to do. This says what is wrong and why the test will not skip: a skipped
 * pixel test beside a green gate is the guard that never runs, which is the defect this file exists
 * to catch one layer up.
 */
function requireFfmpeg(): void {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
  } catch {
    throw new Error(
      "ffmpeg is required for this test and is not installed in this job. " +
        "Run `node scripts/ensure-ffmpeg.mjs` before the suite (the deploy gate and the quality gate both do), " +
        "or install it locally. This test will not skip: a skipped pixel check is a green gate over nothing.",
    );
  }
}

requireFfmpeg();

/** The lowest run of bright rows in the frame: the caption block's own bottom edge. */
function lowestTextBand(pngPath: string): { bottom: number; top: number } {
  // Convert to a one-pixel-wide column of row means: a row containing text is brighter than the empty
  // background around it, so the lowest bright row is the caption block's bottom edge.
  const raw = execFileSync("ffmpeg", [
    "-v", "error",
    "-i", pngPath,
    "-vf", "scale=1:" + HEIGHT + ":flags=area,format=gray",
    "-f", "rawvideo", "-",
  ], { maxBuffer: 8 * 1024 * 1024 });
  const column = Array.from(raw as Buffer);
  const threshold = Math.max(...column) * 0.55;
  let bottom = -1;
  for (let y = column.length - 1; y >= 0; y -= 1) {
    if (column[y] > threshold) { bottom = y; break; }
  }
  assert.ok(bottom >= 0, "the rendered frame contains no text at all");
  return { bottom, top: bottom };
}

function renderFrame(label: string, env: Record<string, string | undefined>): { pngPath: string; bottom: number } {
  const composition = resolveVideoComposition({ category: "quran", seed: "caption-position-check", width: WIDTH, height: HEIGHT });
  const verse = "فَسُبْحَانَ اللَّهِ حِينَ تَمْسُونَ وَحِينَ تُصْبِحُونَ";
  const previous = process.env.VIDEO_FULL_FRAME_LOOK;
  if (env.VIDEO_FULL_FRAME_LOOK === undefined) delete process.env.VIDEO_FULL_FRAME_LOOK;
  else process.env.VIDEO_FULL_FRAME_LOOK = env.VIDEO_FULL_FRAME_LOOK;
  const ass = makeAss(
    verse,
    "سورة الروم",
    "https://quran.com/30",
    null,
    DURATION_SECONDS,
    DURATION_SECONDS,
    composition,
    "quran",
    "general",
    "caption-position-check",
  );
  if (previous === undefined) delete process.env.VIDEO_FULL_FRAME_LOOK;
  else process.env.VIDEO_FULL_FRAME_LOOK = previous;

  mkdirSync(OUT, { recursive: true });
  const assPath = path.join(OUT, label + ".ass");
  const pngPath = path.join(OUT, label + ".png");
  writeFileSync(assPath, ass, "utf8");
  // Two seconds in, not the first frame: the verse cue starts after the opening beat, so a frame at
  // t=0 shows the badge and the title and no caption at all - which reads as "the caption is missing"
  // rather than "the sample was taken too early".
  execFileSync("ffmpeg", [
    "-v", "error", "-y",
    "-f", "lavfi", "-i", "color=c=0x101010:s=" + WIDTH + "x" + HEIGHT + ":d=3",
    "-ss", "2",
    "-vf", "ass=filename=" + assPath + ":fontsdir=public/fonts:shaping=complex",
    "-frames:v", "1", pngPath,
  ]);
  return { pngPath, bottom: lowestTextBand(pngPath).bottom };
}

const lookOn = renderFrame("look-on", { VIDEO_FULL_FRAME_LOOK: "on" });
const lookOff = renderFrame("look-off", { VIDEO_FULL_FRAME_LOOK: "off" });

// The margin this film is drawn with, resolved the way the renderer resolves it: the look follows the
// film's own shape, so a 12-second vertical film is in the clip band and its caption sits at the clip
// margin, not the film margin. Asserting the film margin here would have measured the wrong band and
// called a correct render a defect. `fullFrameLook({...})` alone answers the film band only.
const lookOnResolved = (() => {
  const previous = process.env.VIDEO_FULL_FRAME_LOOK;
  process.env.VIDEO_FULL_FRAME_LOOK = "on";
  const resolved = lookForFilmShape({ width: WIDTH, height: HEIGHT, durationSeconds: DURATION_SECONDS });
  if (previous === undefined) delete process.env.VIDEO_FULL_FRAME_LOOK;
  else process.env.VIDEO_FULL_FRAME_LOOK = previous;
  return resolved;
})();
const band = lookOnResolved.clip ? "clip" : "film";
const margin = fullFrameCaptionMargin(HEIGHT, lookOnResolved);
const expectedBottom = HEIGHT - margin;
const tolerance = Math.round(HEIGHT * 0.02);

assert.ok(
  Math.abs(lookOn.bottom - expectedBottom) <= tolerance,
  `with the look on the caption's bottom edge must sit at the look's own margin: expected ${expectedBottom}px from the top ` +
    `(margin ${margin}px), measured ${lookOn.bottom}px, tolerance ${tolerance}px. Frames: ${lookOn.pngPath}`,
);

// Both directions: the off-switch has to mean what it says, or the "one variable restores the card look"
// promise is untrue and nobody would find out until someone needed it.
assert.ok(
  lookOff.bottom < lookOn.bottom - Math.round(HEIGHT * 0.1),
  `with the look off the caption must sit materially higher than with it on: look-on bottom ${lookOn.bottom}px, ` +
    `look-off bottom ${lookOff.bottom}px. Frames: ${lookOn.pngPath} and ${lookOff.pngPath}`,
);

console.log(
  `caption position: look-on bottom ${lookOn.bottom}px (expected ${expectedBottom}px, ${band} band margin ${margin}px), ` +
    `look-off bottom ${lookOff.bottom}px - the caption follows the switch`,
);
