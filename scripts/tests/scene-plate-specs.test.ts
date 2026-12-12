import assert from "node:assert/strict";
import {
  PLATE_HEIGHT,
  PLATE_SECONDS,
  PLATE_WIDTH,
  SCENE_PLATE_SPECS,
  lightenHex,
  scenePlateFfmpegArgs,
  scenePlatePalette,
} from "../../src/features/videos/services/scene-plate-specs";
import { PLATE_TREATMENTS } from "../../src/features/videos/services/scene-plate-specs";
import { resolveVideoComposition } from "../../src/features/videos/services/video-composition";

// A plate is the category's own palette, read from the composition preset rather than typed
// again, so it cannot drift away from the look the renderer draws.
for (const spec of SCENE_PLATE_SPECS) {
  const preset = resolveVideoComposition({
    category: spec.topic,
    audience: spec.audience ?? "general",
    seed: spec.id,
    width: PLATE_WIDTH,
    height: PLATE_HEIGHT,
  });
  const palette = scenePlatePalette(spec);
  assert.equal(palette.panelHex, preset.panelHex, `${spec.id} must use its category panel colour`);
  assert.equal(palette.accentHex, preset.accentHex, `${spec.id} must use its category accent`);
}

// The arguments render a real vertical plate with no audio and no burned-in text.
const args = scenePlateFfmpegArgs(SCENE_PLATE_SPECS[0], "/tmp/plate.mp4");
assert.ok(args.join(" ").includes("gradients=s="), "the field is a gradient, not a flat colour");
assert.ok(args.some((arg) => arg.includes("speed=0")), "a static field: the default speed collapses it to one colour");
assert.ok(args.includes("-an"), "plates carry no audio: the narration is the recitation");
assert.ok(args.includes(String(PLATE_SECONDS)));
assert.ok(!args.join(" ").includes("drawtext"), "a plate carries no text, or it stops being reusable");
assert.equal(PLATE_WIDTH, 1080);
assert.equal(PLATE_HEIGHT, 1920);

// The first version drew the panel colour flat under a darkening overlay and rendered almost
// pure black, so the lightening is a real function with real bounds.
assert.equal(lightenHex("000000", 0), "000000");
assert.equal(lightenHex("000000", 1), "FFFFFF");
assert.equal(lightenHex("#06130F", 0.5), lightenHex("06130F", 0.5));
assert.notEqual(lightenHex("06130F", 0.45), "06130F");

// Every plate is a distinct register slot: two plates may not claim the same topic and mood.
const slots = SCENE_PLATE_SPECS.map((spec) => `${spec.topic}/${spec.mood}`);
assert.equal(new Set(slots).size, slots.length, "each plate covers one register slot, no duplicates");

// A mood is a geometry, not a colour: quran calm and quran solemn share one palette, and if mood
// only moved a hex they would be the same plate and the library would offer two identical choices.
const signatures = Object.entries(PLATE_TREATMENTS).map(([mood, t]) => `${mood}:${t.axis}:${t.bands}:${t.bandHeight}:${t.depth}`);
assert.equal(new Set(signatures).size, signatures.length, "each mood must render differently from the others");

const calmArgs = scenePlateFfmpegArgs(SCENE_PLATE_SPECS.find((s) => s.id === "quran-calm")!, "/tmp/a.mp4").join(" ");
const solemnArgs = scenePlateFfmpegArgs(SCENE_PLATE_SPECS.find((s) => s.id === "quran-solemn")!, "/tmp/b.mp4").join(" ");
assert.notEqual(calmArgs, solemnArgs, "two moods of one category may not render identical plates");

// Kids is addressed by audience, not by category, or it would silently take the editorial preset.
const kids = SCENE_PLATE_SPECS.find((s) => s.id === "kids-calm")!;
assert.equal(kids.audience, "kids");

console.log("scene-plate-specs: plates use the category palette, render as motion, and carry no text");
