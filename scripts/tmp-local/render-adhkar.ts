/**
 * LOCAL-ONLY staged render driver for the sixteen adhkar videos.
 *
 * It is not the production worker: no queue row, no Cloudinary upload, no publishing.
 * It uses the repo's own card layout (makeAss), composition profile, caption pagination,
 * duration rule and encode settings, and writes an mp4 to disk for review.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { resolveVideoComposition } from "../../src/features/videos/services/video-composition";
import { resolveRenderDuration, resolveRenderVideoBitrateCap } from "../../src/features/videos/services/render-duration";
import { findAdhkarCardTextProblem } from "../../src/features/videos/services/adhkar-card-text";
import { makeAss } from "../jobs/template-video-automation";

type Job = {
  id: string;
  yt: string;
  title: string;
  text: string;
  sourceLabel: string;
  asset: string;
  seed: string;
  outDir: string;
};

const W = 1080;
const H = 1920;
const VOICE = "ar-SA-HamedNeural";
const RATE = "-10%";
const PITCH = "-1Hz";

function sh(cmd: string, args: string[]) {
  return execFileSync(cmd, args, { maxBuffer: 16 * 1024 * 1024, encoding: "utf8" });
}

function probeDuration(file: string): number {
  const out = sh("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", file]);
  return Number(out.trim());
}

async function render(job: Job) {
  const temp = `/tmp/render/${job.yt}`;
  mkdirSync(temp, { recursive: true });
  mkdirSync(job.outDir, { recursive: true });

  const problem = findAdhkarCardTextProblem(job.text);
  if (problem) throw new Error(`${job.yt}: card text refused (${problem.code} "${problem.match}")`);

  // 1. Background plate from the template asset the video was built with.
  const svg = path.join(process.cwd(), "public/video/templates", job.asset + ".svg");
  if (!existsSync(svg)) throw new Error(`${job.yt}: missing template asset ${svg}`);
  const background = path.join(temp, "background.png");
  const sharp = (await import("sharp")).default;
  await sharp(svg).resize(W, H).png().toFile(background);

  // 2. Narration with the repo's Arabic TTS script and the hadith_male_msa profile.
  const audio = path.join(temp, "narration.mp3");
  sh("python3", [
    "scripts/generate-arabic-voice.py",
    "--text", job.text,
    "--output", audio,
    "--voice", VOICE,
    `--rate=${RATE}`,
    `--pitch=${PITCH}`,
  ]);
  const audioDuration = probeDuration(audio);
  const duration = resolveRenderDuration(audioDuration, 25, 60);

  // 3. The card, drawn by the repo's own ASS builder.
  const composition = resolveVideoComposition({
    category: "adhkar",
    audience: "general",
    seed: job.seed,
    width: W,
    height: H,
  });
  const assPath = path.join(temp, "captions.ass");
  writeFileSync(
    assPath,
    makeAss(job.text, job.title, job.sourceLabel, null, duration, audioDuration, composition, "adhkar", "general", job.seed, "balanced", undefined),
    "utf8",
  );

  // 4. Compose, with the worker's own filter chain and encode settings.
  const panelX = composition.panelLeft;
  const panelY = composition.panelTop;
  const panelW = composition.panelPixelWidth;
  const panelH = composition.panelPixelHeight;
  const accentX = panelX + Math.round(panelW * 0.055);
  const accentY = panelY + Math.round(panelH * 0.075);
  const accentW = Math.max(24, Math.round(panelW * 0.28));
  const cameraX = composition.cameraPath === "left-to-right" ? "(0.12+0.76*min(on/1800,1))"
    : composition.cameraPath === "right-to-left" ? "(0.88-0.76*min(on/1800,1))" : "0.50";
  const cameraY = composition.cameraPath === "top-to-bottom" ? "(0.12+0.76*min(on/1800,1))"
    : composition.cameraPath === "bottom-to-top" ? "(0.88-0.76*min(on/1800,1))" : "0.50";
  const cameraFilter = "zoompan=z='min(zoom+" + composition.zoomIncrement + ",1.06)':x='(iw-iw/zoom)*" +
    cameraX + "':y='(ih-ih/zoom)*" + cameraY + "':d=1:s=" + W + "x" + H + ":fps=30";
  const fadeOutStart = Math.max(0, duration - 0.8);
  const filter = [
    cameraFilter,
    `drawbox=x=${panelX}:y=${panelY}:w=${panelW}:h=${panelH}:color=0x${composition.panelHex}@${composition.panelOpacity}:t=fill`,
    `drawbox=x=${panelX}:y=${panelY}:w=${panelW}:h=${panelH}:color=0x${composition.accentHex}@0.38:t=2`,
    `drawbox=x=${accentX}:y=${accentY}:w=${accentW}:h=${composition.accentThickness}:color=0x${composition.accentHex}@0.92:t=fill`,
    `drawbox=x=${panelX + panelW - composition.accentThickness - Math.round(panelW * 0.055)}:y=${panelY + Math.round(panelH * 0.075)}:w=${composition.accentThickness}:h=${Math.round(panelH * 0.28)}:color=0x${composition.accentHex}@0.62:t=fill`,
    "eq=contrast=" + composition.contrast + ":saturation=" + composition.saturation + ":brightness=0.00",
    "unsharp=5:5:0.25:5:5:0.0",
    "vignette=PI/5",
    "fade=t=in:st=0:d=0.5",
    "fade=t=out:st=" + fadeOutStart.toFixed(2) + ":d=0.8",
    "ass=filename=" + assPath + ":fontsdir=" + path.join(process.cwd(), "public/fonts"),
    "format=yuv420p",
  ].join(",");
  const bitrate = resolveRenderVideoBitrateCap(duration, true);
  const out = path.join(job.outDir, `${job.yt}.mp4`);
  if (existsSync(out)) { console.log("SKIP " + job.yt + " (already rendered)"); return; }
  sh("ffmpeg", [
    "-y", "-loop", "1", "-framerate", "30", "-i", background, "-i", audio,
    "-map", "0:v:0", "-map", "1:a:0",
    "-t", duration.toFixed(2),
    "-vf", filter,
    "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-profile:v", "high",
    "-maxrate", String(bitrate), "-bufsize", String(bitrate * 2),
    "-pix_fmt", "yuv420p", "-r", "30", "-movflags", "+faststart",
    "-metadata:s:v:0", "language=ara",
    "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
    "-af", [
      "highpass=f=65", "lowpass=f=16000",
      "acompressor=threshold=-18dB:ratio=2.5:attack=20:release=250:makeup=2",
      "loudnorm=I=-16:TP=-1.5:LRA=11",
      `afade=t=out:st=${Math.max(0, audioDuration - 0.55).toFixed(2)}:d=${Math.min(0.55, Math.max(0.15, audioDuration)).toFixed(2)}`,
      `apad=whole_dur=${duration.toFixed(2)}s`,
    ].join(","),
    "-metadata:s:a:0", "language=ara",
    "-metadata", "title=" + job.title.slice(0, 180),
    "-metadata", "comment=ZIKR adhkar staged re-render (local driver)",
    out,
  ]);
  const size = probeDuration(out);
  console.log(JSON.stringify({ yt: job.yt, out, duration: Number(size.toFixed(2)), audioDuration: Number(audioDuration.toFixed(2)), panel: { x: panelX, y: panelY, w: panelW, h: panelH } }));
}

const jobsFile = process.argv[2];
if (!jobsFile) throw new Error("usage: render-adhkar.ts <jobs.json>");
const jobs: Job[] = JSON.parse(readFileSync(jobsFile, "utf8"));
const limit = Number(process.env.RENDER_LIMIT ?? 99);
let rendered = 0;
for (const job of jobs.filter((candidate) => !existsSync(path.join(candidate.outDir, candidate.yt + ".mp4")))) {
  if (rendered >= limit) break;
  try {
    await render(job);
    rendered += 1;
  } catch (error) {
    console.error("FAILED " + job.yt + ": " + (error instanceof Error ? error.message : String(error)));
  }
}
