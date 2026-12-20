/**
 * LOCAL-ONLY proof render for clip mode. Not the production worker: no queue row, no upload, no publishing.
 *
 * It uses the repo's own caption builder (makeAss), the repo's own scrim geometry (fullFrameScrimBoxes), the
 * quran composition preset and the clip look, and writes one 1080x1920 clip plus three frames to disk. The
 * band gate is run on the frames it just rendered, so the proof and the gate measure the same pixels.
 *
 *   node --import tsx scripts/tmp-local/render-clip.ts
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { resolveVideoComposition } from "../../src/features/videos/services/video-composition";
import { resolveRenderVideoBitrateCap } from "../../src/features/videos/services/render-duration";
import { clipFrameLook, fullFrameScrimBoxes } from "../../src/features/videos/services/full-frame-look";
import { evaluateClipTextBandFrames, type ClipTextFrame } from "../../src/features/videos/services/clip-text-band-gate";
import { quranFilmBodyText, type QuranFilmAyah } from "../../src/features/videos/services/quran-ayah-pages";
import { makeAss } from "../jobs/template-video-automation";

const W = 1080;
const H = 1920;
const OUT = "/downloads/clip-proof";
const MASTER = "/downloads/jumuah.mp4";
const PLATE = path.join(process.cwd(), "media/background-store/quran/quran-well-palms-pull.mp4");
const PARENT_URL = "https://www.youtube.com/watch?v=gyygzU-nqUI";
const CLIP = { fromAyah: 1, toAyah: 1 };
const IN_SECONDS = 0;
const OUT_SECONDS = 18.5;

function sh(command: string, args: string[]) {
  return execFileSync(command, args, { maxBuffer: 64 * 1024 * 1024, encoding: "utf8" });
}

function probeDuration(file: string): number {
  return Number(sh("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", file]).trim());
}

// 1. The chapter's own words, from the corpus the films are rendered from.
type MushafRow = { surah_id: number; ayah_number: number; text_ar?: string | null; text_uthmani?: string | null };
const mushaf = JSON.parse(readFileSync("public/quran/mushaf-hafs.json", "utf8")) as MushafRow[];
const ayahs: QuranFilmAyah[] = mushaf
  .filter((row) => row.surah_id === 62 && row.ayah_number >= 1 && row.ayah_number <= 11)
  .sort((left, right) => left.ayah_number - right.ayah_number)
  .map((row) => ({ ayahNumber: row.ayah_number, text: String(row.text_uthmani ?? row.text_ar ?? "") }));
if (ayahs.length !== 11) throw new Error("expected 11 ayahs of al-Jumu'ah, found " + ayahs.length);

mkdirSync(OUT, { recursive: true });

// 2. The clip's audio: the film's own recitation for the window the clip covers.
const audioPath = path.join(OUT, "ayah01.m4a");
sh("ffmpeg", ["-y", "-nostdin", "-ss", String(IN_SECONDS), "-t", String(OUT_SECONDS), "-i", MASTER, "-vn", "-c:a", "aac", "-b:a", "192k", audioPath]);
const audioDuration = probeDuration(audioPath);
const duration = Math.max(audioDuration, OUT_SECONDS - IN_SECONDS);

// 3. The clip's look, and the row it would carry.
const look = clipFrameLook();
const composition = resolveVideoComposition({
  category: "quran",
  audience: "general",
  seed: "auto-friday-quran-2026-12-18",
  width: W,
  height: H,
});
const request = {
  id: "auto-friday-quran-2026-12-18-clip01",
  content: {
    quranAyahs: ayahs,
    clip: {
      parentRequestId: "auto-friday-quran-2026-12-18",
      parentUrl: PARENT_URL,
      fromAyah: CLIP.fromAyah,
      toAyah: CLIP.toAyah,
    },
  },
};

// 4. The caption, built by the renderer's own ASS builder with the clip look.
const assPath = path.join(OUT, "clip01.ass");
const ass = makeAss(
  quranFilmBodyText(ayahs),
  "سورة الجمعة — الآيات ١-١١",
  "https://tanzil.net",
  null,
  duration,
  audioDuration,
  composition,
  "quran",
  "general",
  "auto-friday-quran-2026-12-18",
  "balanced",
  undefined,
  request,
  300,
  look,
);
writeFileSync(assPath, ass, "utf8");

// 5. The picture: the scene plate, the clip scrim, the grade and the caption - the worker's own chain.
const cameraFilter =
  "zoompan=z='min(zoom+" + look.zoomStepPerFrame + "," + look.zoomMax + ")':x='(iw-iw/zoom)*0.5':y='(ih-ih/zoom)*0.5':d=1:s=" + W + "x" + H + ":fps=30";
const sourceFilter = "fps=30,scale=" + W + ":" + H + ":force_original_aspect_ratio=increase,crop=" + W + ":" + H + ",setsar=1," + cameraFilter;
const scrimBoxes = fullFrameScrimBoxes({ width: W, height: H, look });
const filter = [
  sourceFilter,
  ...scrimBoxes,
  "eq=contrast=" + composition.contrast + ":saturation=" + composition.saturation + ":brightness=0.00",
  "unsharp=5:5:0.25:5:5:0.0",
  "vignette=PI/5",
  "ass=filename=" + assPath + ":fontsdir=" + path.join(process.cwd(), "public/fonts") + ":shaping=complex",
  "format=yuv420p",
].join(",");
const bitrate = resolveRenderVideoBitrateCap(duration, true);
const outPath = path.join(OUT, "jumuah-ayah01-clipmode.mp4");
sh("ffmpeg", [
  "-y", "-nostdin", "-stream_loop", "-1", "-i", PLATE, "-i", audioPath,
  "-map", "0:v:0", "-map", "1:a:0",
  "-t", duration.toFixed(2),
  "-vf", filter,
  "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-profile:v", "high",
  "-maxrate", String(bitrate), "-bufsize", String(bitrate * 2),
  "-pix_fmt", "yuv420p", "-r", "30", "-movflags", "+faststart",
  "-metadata:s:v:0", "language=ara",
  "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
  "-metadata:s:a:0", "language=ara",
  outPath,
]);

// 6. Frames: three PNGs to look at, three raw gray buffers to measure.
const samples = [1.0, duration / 2, Math.max(0.5, duration - 1.2)];
const labels = ["start", "middle", "end"];
const grayFrames: ClipTextFrame[] = [];
for (let index = 0; index < samples.length; index += 1) {
  const seconds = samples[index];
  const png = path.join(OUT, "frame-" + labels[index] + ".png");
  sh("ffmpeg", ["-y", "-nostdin", "-ss", seconds.toFixed(2), "-i", outPath, "-frames:v", "1", png]);
  const raw = execFileSync("ffmpeg", [
    "-v", "error", "-nostdin", "-ss", seconds.toFixed(2), "-i", outPath,
    "-frames:v", "1", "-vf", "scale=" + W + ":" + H, "-f", "rawvideo", "-pix_fmt", "gray", "-",
  ], { maxBuffer: 64 * 1024 * 1024 });
  grayFrames.push({ width: W, height: H, gray: new Uint8Array(raw) });
}

const verdict = evaluateClipTextBandFrames(grayFrames, { labels });

// 7. A row-luma profile, so the scrim's falloff is a number and not only a picture.
const middle = grayFrames[1];
const profile: string[] = ["row,meanLuma"];
for (let row = 0; row < H; row += 1) {
  let sum = 0;
  for (let column = 0; column < W; column += 1) sum += middle.gray[row * W + column];
  profile.push(row + "," + (sum / W).toFixed(2));
}
writeFileSync(path.join(OUT, "row-luma-middle.csv"), profile.join("\n") + "\n", "utf8");

const worstStep = (() => {
  const mean = (row: number) => {
    let sum = 0;
    for (let column = 0; column < W; column += 1) sum += middle.gray[row * W + column];
    return sum / W;
  };
  let worst = { row: 0, step: 0 };
  // Below the safe line and above the verse: the rows where the scrim's falloff is the only thing changing.
  for (let row = 1250; row < 1430; row += 1) {
    const step = Math.abs(mean(row) - mean(row - 1));
    if (step > worst.step) worst = { row, step };
  }
  return worst;
})();

console.log(JSON.stringify({
  out: outPath,
  duration: Number(duration.toFixed(2)),
  audioDuration: Number(audioDuration.toFixed(2)),
  assLines: ass.split("\n").filter((line) => line.startsWith("Dialogue: 1,")).length,
  scrimBoxes: scrimBoxes.length,
  band: verdict.band,
  gate: { ok: verdict.ok, minRow: verdict.minRow, maxRow: verdict.maxRow, reason: verdict.reason },
  worstRowStepAroundSafeLine: worstStep,
  frames: labels.map((label, index) => ({ label, seconds: samples[index], file: path.join(OUT, "frame-" + label + ".png") })),
}, null, 2));
