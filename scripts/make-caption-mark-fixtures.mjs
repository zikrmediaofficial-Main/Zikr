#!/usr/bin/env node
/**
 * Regenerate the two frames the mark check is calibrated on.
 *
 * Run from the repository root, with ffmpeg on PATH:
 *
 *   node scripts/make-caption-mark-fixtures.mjs
 *
 * It draws the probe's own verse through the same style block, size and position the Quran
 * composition uses, through ffmpeg's subtitles filter with `fontsdir=public/fonts`, once per
 * family, and writes both frames into scripts/tests/fixtures/caption-marks. The Amiri frame is
 * the one a reader should look at before the reference in caption-mark-reference.ts is trusted:
 * every fatha, damma, shadda and dot must sit on the letter it belongs to. The Noto Naskh frame
 * is the defect that published on 2026-12-14, kept so the check can be shown to fail on it.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const PROBE_ARABIC_TEXT = "إِنَّا أَعْطَيْنَاكَ الْكَوْثَرَ";
const WIDTH = 1080;
const HEIGHT = 1920;
const FONTS = [
  { family: "Amiri", file: "amiri-attached.png" },
  { family: "Noto Naskh Arabic", file: "naskh-detached.png" },
];

const ass = (family) =>
  [
    "[Script Info]",
    "ScriptType: v4.00+",
    "PlayResX: " + WIDTH,
    "PlayResY: " + HEIGHT,
    "WrapStyle: 2",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    // The Quran preset's Verse style at its vertical body size, exactly as makeAss writes it.
    "Style: Verse," + family + ",64,&H00FFFFFF,&H00000000,&H00101513,&H9A07110E,0,0,0,0,100,100,0,0,1,3,2,5,100,100,190,1",
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    "Dialogue: 1,0:00:00.00,0:00:10.00,Verse,,0,0,0,,{\\fad(0,0)\\an5\\pos(" +
      WIDTH / 2 + "," + Math.round(HEIGHT * 0.515) + ")}" + PROBE_ARABIC_TEXT,
    "",
  ].join("\n");

const temp = mkdtempSync(path.join(tmpdir(), "caption-marks-"));
const outDir = path.join("scripts", "tests", "fixtures", "caption-marks");
for (const { family, file } of FONTS) {
  const assPath = path.join(temp, family.replace(/\s+/g, "-") + ".ass");
  writeFileSync(assPath, ass(family), "utf8");
  execFileSync("ffmpeg", [
    "-v", "error", "-y",
    "-f", "lavfi", "-i", "color=c=0x101010:s=" + WIDTH + "x" + HEIGHT + ":d=0.1",
    "-vf", "subtitles=" + assPath + ":fontsdir=public/fonts",
    "-frames:v", "1", "-pix_fmt", "rgb24",
    path.join(outDir, file),
  ]);
  console.log("wrote " + path.join(outDir, file) + " (" + family + ")");
}
console.log("Look at amiri-attached.png before trusting the reference layout.");
