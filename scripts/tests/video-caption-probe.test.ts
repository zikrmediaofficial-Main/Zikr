import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { PNG } from "pngjs";
import { buildProbeAss, probeCaptionRendering, assertCaptionRendersArabic, PROBE_ARABIC_TEXT } from "../../src/features/videos/services/caption-render-probe";

const fixtureDir = path.join(process.cwd(), "scripts", "tests", "fixtures", "poster-glyphs");

// The probe has to use the composition's own style block and read pixels, because
// every shape-level check passed while three videos shipped with notdef boxes.

const ass = [
  "[Script Info]",
  "ScriptType: v4.00+",
  "PlayResX: 1080",
  "PlayResY: 1920",
  "",
  "[V4+ Styles]",
  "Format: Name, Fontname, Fontsize",
  "Style: Verse,Noto Naskh Arabic,72",
  "Style: Brand,Noto Naskh Arabic,30",
  "",
  "[Events]",
  "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  "Dialogue: 0,0:00:00.00,0:00:05.00,Verse,,0,0,0,,the real verse line",
  "",
].join("\n");

const built = buildProbeAss(ass);
assert.ok(built.ass.includes("Style: Verse,Noto Naskh Arabic,72"), "keeps the real style block");
assert.ok(built.ass.includes("Style: Brand,Noto Naskh Arabic,30"), "keeps every style, not just the first");
assert.ok(!built.ass.includes("the real verse line"), "drops the real dialogues");
assert.ok(built.ass.includes(PROBE_ARABIC_TEXT), "draws a known Arabic string");
assert.equal(built.style, "Verse");
assert.equal(built.ass.indexOf("[Events]") > built.ass.indexOf("[V4+ Styles]"), true, "events come last");

assert.throws(() => buildProbeAss("[Script Info]\n"), /no \[Events\] section/);
assert.throws(() => buildProbeAss("[Script Info]\n[Events]\n"), /declares no styles/);

// Real frames, not drawings: the probe is fed a known-bad poster (boxes) and a
// known-good one (Arabic) from the committed fixture set, the same frames the
// poster gate is calibrated on.
const fixture = (prefix: string) => {
  const name = readdirSync(fixtureDir).filter((f) => f.startsWith(prefix) && f.endsWith(".png"))[0];
  const png = PNG.sync.read(readFileSync(path.join(fixtureDir, name)));
  const gray = new Uint8Array(png.width * png.height);
  for (let i = 0, p = 0; i < gray.length; i += 1, p += 4) gray[i] = png.data[p];
  return { width: png.width, height: png.height, gray };
};
const bad = fixture("bad-");
const good = fixture("good-");

const failed = await probeCaptionRendering({
  assSource: ass, fontDir: "/fonts", width: bad.width, height: bad.height,
  writeProbe: () => "/tmp/probe.ass",
  run: async () => bad.gray,
});
assert.equal(failed.report.tofu, true, "a known-bad frame is detected");
assert.throws(() => assertCaptionRendersArabic(failed, "/fonts"), /rendered boxes instead of Arabic/);

const passes = await probeCaptionRendering({
  assSource: ass, fontDir: "/fonts", width: good.width, height: good.height,
  writeProbe: () => "/tmp/probe.ass",
  run: async () => good.gray,
});
assert.equal(passes.report.tofu, false, "a known-good frame passes");
assertCaptionRendersArabic(passes, "/fonts");

// A blank frame is not a pass either: it proves nothing.
const blank = { width: 200, height: 120, gray: new Uint8Array(200 * 120).fill(10) };
const nothing = await probeCaptionRendering({
  assSource: ass, fontDir: "/fonts", width: blank.width, height: blank.height,
  writeProbe: () => "/tmp/probe.ass",
  run: async () => blank.gray,
});
assert.equal(nothing.report.tofu, false);
assert.throws(() => assertCaptionRendersArabic(nothing, "/fonts"), /nothing was drawn at all/);

// A blank frame with no ink at all is not a pass either: it proves nothing.
assert.equal(nothing.latinInk, 0, "a blank probe frame has no ink");
assert.ok(passes.latinInk > 0, "the known-good frame has ink");

// A short read from ffmpeg is a failed probe, not a pass.
await assert.rejects(
  probeCaptionRendering({
    assSource: ass, fontDir: "/fonts", width: 200, height: 120,
    writeProbe: () => "/tmp/probe.ass",
    run: async () => new Uint8Array(10),
  }),
  /expected 24000/,
);

console.log("video-caption-probe: ok");
