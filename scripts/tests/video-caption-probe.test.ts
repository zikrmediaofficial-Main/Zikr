import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { PNG } from "pngjs";
import { buildProbeAss, captionStyleOf, probeCaptionRendering, assertCaptionRendersArabic, PROBE_ARABIC_TEXT } from "../../src/features/videos/services/caption-render-probe";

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

// The end card is where the three masters were unreadable, and the poster is
// frame 0, so the gate has to score the last card too.
{
  const { endCardTime, assertEndCardHasText } = await import("../../src/features/videos/services/caption-render-probe");
  const withEndCard = [
    "[Script Info]",
    "[V4+ Styles]",
    "Style: Verse,Noto Naskh Arabic,72",
    "",
    "[Events]",
    "Dialogue: 0,0:00:00.00,0:00:05.00,Verse,,0,0,0,,verse line",
    "Dialogue: 0,0:00:23.80,0:00:30.00,EndCard,,0,0,0,,end card line",
    "Dialogue: 0,0:00:24.60,0:00:30.00,EndCard,,0,0,0,,second end card line",
  ].join("\n");
  assert.equal(endCardTime(withEndCard), 24.6, "latest end card start wins");
  assert.equal(endCardTime("[Events]\nDialogue: 0,0:00:01.00,0:00:02.00,Verse,,0,0,0,,x"), null, "no end card, no time");

  const badEndCard = { width: bad.width, height: bad.height, gray: bad.gray };
  assert.throws(() => assertEndCardHasText(badEndCard, 24.7), /boxes instead of Arabic/);

  const empty = { width: 400, height: 300, gray: new Uint8Array(400 * 300).fill(20) };
  assert.throws(() => assertEndCardHasText(empty, 24.7), /carries no text/);

  const real = assertEndCardHasText({ width: good.width, height: good.height, gray: good.gray }, 24.7);
  assert.ok(real.textComponents >= 15, "a real text frame has hundreds of glyph marks: " + real.textComponents);
  console.log("end card probe: ok — " + real.textComponents + " glyph marks on the good frame");
}

// The probe used to draw with the first Style in the file, which is the Badge — a 24px corner
// label. On 2026-12-13 that probe passed on a master whose captions and end card were entirely
// notdef boxes, because one 24px line is too little ink for the box scorer to judge. It has to
// draw in the style a reader reads.
const probeAss = [
  "[Script Info]",
  "ScriptType: v4.00+",
  "PlayResX: 1080",
  "PlayResY: 1920",
  "",
  "[V4+ Styles]",
  "Format: Name, Fontname, Fontsize",
  "Style: Badge,Noto Naskh Arabic,24",
  "Style: Verse,Noto Naskh Arabic,64",
  "Style: EndCard,Noto Naskh Arabic,20",
  "",
  "[Events]",
  "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  "Dialogue: 5,0:00:00.00,0:00:10.00,Badge,,0,0,0,,شارة",
  "Dialogue: 0,0:00:01.00,0:00:04.00,Verse,,0,0,0,,آية",
  "",
].join("\n");
assert.equal(captionStyleOf(probeAss), "Verse", "the probe draws in the caption style, not the first style in the file");
const builtProbe = buildProbeAss(probeAss);
assert.equal(builtProbe.style, "Verse");
assert.match(builtProbe.ass, /Dialogue: 0,0:00:00\.00,0:00:10\.00,Verse,/, "the probe dialogue carries the caption style");
console.log("caption probe draws in the caption style: ok");
