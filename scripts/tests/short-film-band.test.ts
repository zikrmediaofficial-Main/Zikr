/**
 * A vertical film of a minute or less draws its caption in the band the Shorts feed leaves clear.
 *
 * YouTube decides what is a Short from the file's own format - square or vertical, three minutes or less,
 * uploaded on or after 15 October 2024 - so a film at or under a minute is watched in a feed whose own
 * interface covers the bottom of the frame. Its last line used to land at y=1757 of 1920, under the player's
 * title and buttons and inside Reels' bottom band.
 *
 * The rule is a layout constant, and a constant that returns 1248 proves nothing about where the words went.
 * So this renders frames through the real caption builder (makeAss), the real scrim geometry
 * (fullFrameScrimBoxes) and the real ass filter, over a BRIGHT plate - the case the scrim exists for - and
 * reads the caption's rows off the pixels. The only difference between the two films below is length: 30 s
 * must sit in the band with the scrim under it, 90 s must sit below the band with the scrim at the foot.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { makeAss } from "../jobs/template-video-automation";
import { resolveVideoComposition } from "../../src/features/videos/services/video-composition";
import {
  clipSafeBand,
  fullFrameScrimBoxes,
  lookForFilmShape,
  SHORT_FORM_MAX_SECONDS,
  type FullFrameLook,
} from "../../src/features/videos/services/full-frame-look";
import { measureClipTextRows, type ClipTextFrame } from "../../src/features/videos/services/clip-text-band-gate";
import type { QuranFilmAyah } from "../../src/features/videos/services/quran-ayah-pages";

const WIDTH = 1080;
const HEIGHT = 1920;
const OUT = process.env.SHORT_FILM_BAND_DIR || "/tmp/short-film-band-check";
/** A plate as bright as a desert midday: the case where a caption without its scrim disappears. */
const BRIGHT_PLATE = "0xE8E0D0";

function requireFfmpeg(): void {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
  } catch {
    throw new Error(
      "ffmpeg is required for this test and is not installed in this job. " +
        "Run `node scripts/ensure-ffmpeg.mjs` before the suite. This test will not skip: a skipped pixel " +
        "check is a green gate over nothing.",
    );
  }
}

requireFfmpeg();
mkdirSync(OUT, { recursive: true });

const ayahs: QuranFilmAyah[] = [
  { ayahNumber: 1, text: "قُلْ يَٰٓأَيُّهَا ٱلْكَٰفِرُونَ" },
  { ayahNumber: 2, text: "لَآ أَعْبُدُ مَا تَعْبُدُونَ" },
];

type Rendered = {
  look: FullFrameLook;
  top: number | null;
  bottom: number | null;
  /** Mean luma of the rows the caption occupies, and of the strip below the safe line. */
  lumaUnderCaption: number;
  lumaBelowBand: number;
};

/** The frame the renderer would draw: caption, scrim, then the ass filter, over a bright plate. */
function renderFilm(label: string, seconds: number): Rendered {
  const composition = resolveVideoComposition({
    category: "quran",
    audience: "general",
    seed: "short-film-band-" + label,
    width: WIDTH,
    height: HEIGHT,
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
    "short-film-band-" + label,
    "balanced",
    undefined,
    { id: "short-film-band-" + label, content: { quranAyahs: ayahs, audience: "general" } },
    300,
  );
  const assPath = path.join(OUT, label + ".ass");
  writeFileSync(assPath, ass, "utf8");
  const look = lookForFilmShape({ width: WIDTH, height: HEIGHT, durationSeconds: seconds });
  const filter = [
    ...fullFrameScrimBoxes({ width: WIDTH, height: HEIGHT, look }),
    "ass=filename=" + assPath + ":fontsdir=" + path.join(process.cwd(), "public/fonts") + ":shaping=complex",
  ].join(",");
  const source = ["-f", "lavfi", "-i", "color=c=" + BRIGHT_PLATE + ":s=" + WIDTH + "x" + HEIGHT + ":d=" + seconds + ":r=30"];
  const at = String(Math.round(seconds * 0.6));
  const png = path.join(OUT, label + ".png");
  execFileSync("ffmpeg", ["-y", "-nostdin", "-v", "error", ...source, "-vf", filter, "-ss", at, "-frames:v", "1", png]);
  const gray = execFileSync("ffmpeg", [
    "-v", "error", "-nostdin", ...source, "-vf", filter, "-ss", at,
    "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "gray", "-",
  ], { maxBuffer: 64 * 1024 * 1024 });
  const frame: ClipTextFrame = { width: WIDTH, height: HEIGHT, gray: new Uint8Array(gray as Buffer) };
  const rows = measureClipTextRows(frame);
  const mean = (from: number, to: number) => {
    let sum = 0;
    let count = 0;
    for (let y = from; y < to; y += 1) {
      for (let x = 0; x < WIDTH; x += 8) {
        sum += frame.gray[y * WIDTH + x];
        count += 1;
      }
    }
    return sum / count;
  };
  return {
    look,
    top: rows.minRow,
    bottom: rows.maxRow,
    lumaUnderCaption: mean(1160, 1240),
    lumaBelowBand: mean(1300, 1500),
  };
}

const band = clipSafeBand(HEIGHT);

// ---------------------------------------------------------------- a Short: in the band, over its scrim
const shortFilm = renderFilm("short-30s", 30);
assert.equal(shortFilm.look.clip, true, "a 30 s vertical film resolves to the clip band");
assert.ok(shortFilm.bottom !== null, "the rendered frame carries caption text to measure");
assert.ok(
  (shortFilm.bottom as number) <= band.bottom,
  "the caption's bottom row is " + shortFilm.bottom + " and the band ends at " + band.bottom +
    ": a vertical film of 30 s must draw above the Shorts player's own controls",
);
assert.ok(
  (shortFilm.top as number) >= band.top,
  "and its top row is " + shortFilm.top + ", not under the player's header either (band top " + band.top + ")",
);
assert.ok(
  shortFilm.lumaUnderCaption < shortFilm.lumaBelowBand - 40,
  "the scrim travels with the caption: the rows it occupies average " + Math.round(shortFilm.lumaUnderCaption) +
    " against " + Math.round(shortFilm.lumaBelowBand) + " below the band, so a bright plate cannot swallow the words",
);

// ---------------------------------------------------------------- not a Short: where it always was
const longFilm = renderFilm("long-90s", 90);
assert.equal(longFilm.look.clip, false, "a 90 s vertical film is a watch-page film and keeps the film band");
assert.ok(
  (longFilm.bottom as number) > band.bottom,
  "and its caption's bottom row is " + longFilm.bottom + ", below the band - the film band is unchanged",
);
assert.ok(
  longFilm.lumaBelowBand < longFilm.lumaUnderCaption - 40,
  "with the scrim still at the foot of the frame: " + Math.round(longFilm.lumaBelowBand) +
    " below the band against " + Math.round(longFilm.lumaUnderCaption) + " in it",
);

// The boundary is the rule, not an accident of these two lengths.
assert.equal(
  lookForFilmShape({ width: WIDTH, height: HEIGHT, durationSeconds: SHORT_FORM_MAX_SECONDS }).clip,
  true,
  "60 s exactly is still a Short",
);
assert.equal(
  lookForFilmShape({ width: WIDTH, height: HEIGHT, durationSeconds: SHORT_FORM_MAX_SECONDS + 1 }).clip,
  false,
  "a second over is not",
);
assert.equal(
  lookForFilmShape({ width: HEIGHT, height: WIDTH, durationSeconds: 30 }).clip,
  false,
  "and a horizontal film is never a Short, whatever its length",
);
assert.equal(
  lookForFilmShape({ width: WIDTH, height: HEIGHT, durationSeconds: 240, clip: true }).clip,
  true,
  "a clip is the clip band whatever its length",
);

console.log(
  "short film band: ok (30 s caption rows " + shortFilm.top + "-" + shortFilm.bottom + " within 269-" + band.bottom +
    ", scrim under it; 90 s rows " + longFilm.top + "-" + longFilm.bottom + " below the band)",
);
