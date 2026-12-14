#!/usr/bin/env node
/**
 * Regenerate the frames the mark check is calibrated on.
 *
 * Run from the repository root:
 *
 *   node scripts/make-caption-mark-fixtures.mjs             # the frames today's renderer draws
 *   FFMPEG_BIN=/path/to/fixed/ffmpeg node scripts/make-caption-mark-fixtures.mjs fixed
 *
 * Two modes, because the check is only honest if it is calibrated on a frame where the marks
 * are where they belong and shown to fail on the frame this renderer draws:
 *
 *   fixed writes the two frames the references are read from: the same text drawn by a renderer
 *     that applies the mark offsets (`shaping=complex`, which is what production now asks for).
 *   production (default) writes the frames the shipped renderer produced: `naskh-detached.png`,
 *     `amiri-1081-production.png` and `amiri-3017-production.png`, all three of which must fail.
 *
 * Both modes draw the probe's own style block, size and position through ffmpeg's subtitles
 * filter with `fontsdir=public/fonts`, so the only thing that varies between the two is the
 * renderer. Look at the frames before trusting the layouts in caption-mark-reference.ts.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const PROBE_ARABIC_TEXT = "إِنَّا أَعْطَيْنَاكَ الْكَوْثَرَ";
/** 30:17, the verse whose marks this renderer drops. The probe verse above does not show it. */
const MARK_TEXT = "فَسُبْحَانَ اللَّهِ حِينَ تَمْسُونَ";
const WIDTH = 1080;
const HEIGHT = 1920;

const mode = process.argv[2] === "fixed" ? "fixed" : "production";
const ffmpeg = process.env.FFMPEG_BIN || "ffmpeg";

const JOBS = mode === "fixed"
  ? [
      { family: "Amiri", text: PROBE_ARABIC_TEXT, file: "amiri-attached.png" },
      { family: "Amiri", text: MARK_TEXT, file: "amiri-3017-attached.png" },
    ]
  : [
      { family: "Noto Naskh Arabic", text: PROBE_ARABIC_TEXT, file: "naskh-detached.png" },
      { family: "Amiri", text: PROBE_ARABIC_TEXT, file: "amiri-1081-production.png" },
      { family: "Amiri", text: MARK_TEXT, file: "amiri-3017-production.png" },
    ];

const ass = (family, text) =>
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
      WIDTH / 2 + "," + Math.round(HEIGHT * 0.515) + ")}" + text,
    "",
  ].join("\n");

const temp = mkdtempSync(path.join(tmpdir(), "caption-marks-"));
const outDir = path.join("scripts", "tests", "fixtures", "caption-marks");
for (const { family, text, file } of JOBS) {
  const assPath = path.join(temp, file.replace(/\.png$/, "") + ".ass");
  writeFileSync(assPath, ass(family, text), "utf8");
  execFileSync(ffmpeg, [
    "-v", "error", "-y",
    "-f", "lavfi", "-i", "color=c=0x101010:s=" + WIDTH + "x" + HEIGHT + ":d=0.1",
    "-vf", "subtitles=" + assPath + ":fontsdir=public/fonts",
    "-frames:v", "1", "-pix_fmt", "rgb24",
    path.join(outDir, file),
  ]);
  console.log("wrote " + path.join(outDir, file) + " (" + family + ", " + text + ")");
}
console.log(mode === "fixed"
  ? "Look at amiri-3017-attached.png: every mark must sit on its letter. That frame is the reference."
  : "Look at naskh-detached.png and amiri-3017-production.png: both must show marks away from their letters.");
