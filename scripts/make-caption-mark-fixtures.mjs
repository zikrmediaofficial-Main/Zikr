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
 *   fixed writes the two frames the references are read from: the Quran caption face - Noto
 *     Naskh Bold at the preset's size - drawn through `ass=` with `shaping=complex`, which is
 *     what production asks for and the only mode that applies HarfBuzz's mark offsets.
 *   production (default) writes the frames that must fail: the same face and weight through
 *     ffmpeg's `subtitles` filter, which forces SIMPLE shaping and lays the marks out in a row,
 *     plus the plain Naskh frame that shipped the defect.
 *
 * Look at the frames before trusting the layouts in caption-mark-reference.ts.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const PROBE_ARABIC_TEXT = "إِنَّا أَعْطَيْنَاكَ الْكَوْثَرَ";
/** 30:17, the verse whose marks the SIMPLE path drops. The probe verse above does not show it. */
const MARK_TEXT = "فَسُبْحَانَ اللَّهِ حِينَ تَمْسُونَ";
const WIDTH = 1080;
const HEIGHT = 1920;
/** The Quran preset's vertical body size and weight: the face every published frame used. */
const QURAN_FAMILY = "Noto Naskh Arabic";
const QURAN_SIZE = 64;
const QURAN_BOLD = 1;
const CAPTION_SHAPING = ":shaping=complex";

const mode = process.argv[2] === "fixed" ? "fixed" : "production";
const ffmpeg = process.env.FFMPEG_BIN || "ffmpeg";

const JOBS = mode === "fixed"
  ? [
      { family: QURAN_FAMILY, bold: 1, shaping: "complex", text: PROBE_ARABIC_TEXT, file: "naskh-bold-attached.png" },
      { family: QURAN_FAMILY, bold: 1, shaping: "complex", text: MARK_TEXT, file: "naskh-bold-3017-attached.png" },
      // The same face at the weight every non-Quran Arabic category is drawn in. Noto Naskh Bold
      // and Noto Naskh Regular do not lay the same marks in the same pixels, so a regular-weight
      // render measured against the bold references reports moved marks that never moved.
      { family: QURAN_FAMILY, bold: 0, shaping: "complex", text: PROBE_ARABIC_TEXT, file: "naskh-regular-attached.png" },
      { family: QURAN_FAMILY, bold: 0, shaping: "complex", text: MARK_TEXT, file: "naskh-regular-3017-attached.png" },
    ]
  : [
      { family: QURAN_FAMILY, bold: 1, shaping: "simple", text: PROBE_ARABIC_TEXT, file: "naskh-bold-1081-simple.png" },
      { family: QURAN_FAMILY, bold: 1, shaping: "simple", text: MARK_TEXT, file: "naskh-bold-3017-simple.png" },
      { family: QURAN_FAMILY, bold: 0, shaping: "simple", text: MARK_TEXT, file: "naskh-detached.png" },
    ];

const ass = (family, bold, text) =>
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
    // The Quran preset's Verse style at its vertical body size and weight, exactly as makeAss writes it.
    "Style: Verse," + family + "," + QURAN_SIZE + ",&H00FFFFFF,&H00000000,&H00101513,&H9A07110E," + bold + ",0,0,0,100,100,0,0,1,3,2,5,100,100,190,1",
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    "Dialogue: 1,0:00:00.00,0:00:10.00,Verse,,0,0,0,,{\\fad(0,0)\\an5\\pos(" +
      WIDTH / 2 + "," + Math.round(HEIGHT * 0.515) + ")}" + text,
    "",
  ].join("\n");

const temp = mkdtempSync(path.join(tmpdir(), "caption-marks-"));
const outDir = path.join("scripts", "tests", "fixtures", "caption-marks");
for (const { family, bold, shaping, text, file } of JOBS) {
  const assPath = path.join(temp, file.replace(/\.png$/, "") + ".ass");
  writeFileSync(assPath, ass(family, bold, text), "utf8");
  // ass= rather than subtitles=, and shaping=complex: ffmpeg 8.0.1 exposes the shaping option on
  // the ass filter only, and its subtitles filter forces simple shaping, which is what draws every
  // diacritic detached from its letter. Both filters share init(), so fontsdir works the same.
  const vf = shaping === "complex"
    ? "ass=filename=" + assPath + ":fontsdir=public/fonts" + CAPTION_SHAPING
    : "subtitles=" + assPath + ":fontsdir=public/fonts";
  execFileSync(ffmpeg, [
    "-v", "error", "-y",
    "-f", "lavfi", "-i", "color=c=0x101010:s=" + WIDTH + "x" + HEIGHT + ":d=0.1",
    "-vf", vf,
    "-frames:v", "1", "-pix_fmt", "rgb24",
    path.join(outDir, file),
  ]);
  console.log("wrote " + path.join(outDir, file) + " (" + family + " " + QURAN_SIZE + " bold=" + bold + " " + shaping + ", " + text + ")");
}
console.log(mode === "fixed"
  ? "Look at naskh-bold-3017-attached.png: every mark must sit on its letter. Those frames are the references."
  : "Look at naskh-bold-3017-simple.png and naskh-detached.png: both must show marks away from their letters.");
