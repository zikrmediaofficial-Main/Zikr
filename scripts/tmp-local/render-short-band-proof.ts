/**
 * LOCAL-ONLY proof that a vertical short actually draws its caption in the band.
 *
 * The rule under test is a layout constant, and a constant that returns 1248 proves nothing about where the
 * words landed. So this renders a frame through the renderer's own caption builder (makeAss) and the
 * renderer's own picture chain (the ass filter over a dark plate), then measures the text's rows on the
 * pixels - the same measurement the band gate uses.
 *
 * Two films are rendered, and the only difference between them is length:
 *   - 30 s, vertical: a Short, so the caption must end at or above 1248.
 *   - 90 s, vertical: not a Short, so it keeps the film band and ends near 1757.
 *
 *   npx tsx scripts/tmp-local/render-short-band-proof.ts
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { resolveVideoComposition } from "../../src/features/videos/services/video-composition";
import { clipSafeBand, fullFrameCaptionMargin, lookForFilmShape } from "../../src/features/videos/services/full-frame-look";
import { measureClipTextRows, type ClipTextFrame } from "../../src/features/videos/services/clip-text-band-gate";
import type { QuranFilmAyah } from "../../src/features/videos/services/quran-ayah-pages";
import { makeAss } from "../jobs/template-video-automation";

const W = 1080;
const H = 1920;
const OUT = "/downloads/short-band-proof";

const ayahs: QuranFilmAyah[] = [
  { ayahNumber: 1, text: "قُلْ يَٰٓأَيُّهَا ٱلْكَٰفِرُونَ" },
  { ayahNumber: 2, text: "لَآ أَعْبُدُ مَا تَعْبُدُونَ" },
];

function sh(command: string, args: string[]): Buffer {
  return execFileSync(command, args, { maxBuffer: 256 * 1024 * 1024 });
}

function renderAndMeasure(label: string, seconds: number) {
  const composition = resolveVideoComposition({
    category: "quran",
    audience: "general",
    seed: "proof-" + label,
    width: W,
    height: H,
  });
  const ass = makeAss(
    ayahs.map((ayah) => ayah.text).join(" "),
    "سورة الكافرون — الآيات ١-٢",
    "https://tanzil.net",
    null,
    seconds,
    seconds,
    composition,
    "quran",
    "general",
    "proof-" + label,
    "balanced",
    undefined,
    { id: "proof-" + label, content: { quranAyahs: ayahs, audience: "general" } },
    300,
    // No look override: the renderer chooses the band from the film's own shape, which is the thing
    // being proved.
  );
  const assPath = path.join(OUT, label + ".ass");
  writeFileSync(assPath, ass, "utf8");
  const png = path.join(OUT, label + ".png");
  sh("ffmpeg", [
    "-y", "-nostdin", "-v", "error",
    "-f", "lavfi", "-i", "color=c=0x0b1411:s=" + W + "x" + H + ":d=" + seconds + ":r=30",
    "-vf", "ass=filename=" + assPath + ":fontsdir=" + path.join(process.cwd(), "public/fonts") + ":shaping=complex",
    "-ss", String(Math.round(seconds * 0.6)),
    "-frames:v", "1", png,
  ]);
  const gray = sh("ffmpeg", [
    "-v", "error", "-nostdin",
    "-f", "lavfi", "-i", "color=c=0x0b1411:s=" + W + "x" + H + ":d=" + seconds + ":r=30",
    "-vf", "ass=filename=" + assPath + ":fontsdir=" + path.join(process.cwd(), "public/fonts") + ":shaping=complex",
    "-ss", String(Math.round(seconds * 0.6)),
    "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "gray", "-",
  ]);
  const frame: ClipTextFrame = { width: W, height: H, gray: new Uint8Array(gray) };
  const rows = measureClipTextRows(frame);
  // The look the renderer actually chose for this shape, and the margin it used.
  const look = lookForFilmShape({ width: W, height: H, durationSeconds: seconds });
  return { label, seconds, png, rows, band: clipSafeBand(H), look: look.clip, margin: fullFrameCaptionMargin(H, look) };
}

mkdirSync(OUT, { recursive: true });
const shortFilm = renderAndMeasure("short-30s", 30);
const longFilm = renderAndMeasure("long-90s", 90);

console.log(JSON.stringify({
  bandBottom: clipSafeBand(H).bottom,
  short: {
    seconds: shortFilm.seconds,
    lookClip: shortFilm.look,
    captionMarginFromBottom: shortFilm.margin,
    textTopRow: shortFilm.rows.minRow,
    textBottomRow: shortFilm.rows.maxRow,
    insideBand: shortFilm.rows.maxRow !== null && shortFilm.rows.maxRow <= clipSafeBand(H).bottom,
    frame: shortFilm.png,
  },
  long: {
    seconds: longFilm.seconds,
    lookClip: longFilm.look,
    captionMarginFromBottom: longFilm.margin,
    textTopRow: longFilm.rows.minRow,
    textBottomRow: longFilm.rows.maxRow,
    insideBand: longFilm.rows.maxRow !== null && longFilm.rows.maxRow <= clipSafeBand(H).bottom,
    frame: longFilm.png,
  },
}, null, 2));
