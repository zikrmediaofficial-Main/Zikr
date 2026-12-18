#!/usr/bin/env node
/**
 * Screen approved clips that have no text-screen verdict yet, and write the verdict.
 *
 * Why this exists. The negative burned-in text screen answers yes to texture on the site's own clay
 * footage, and on 2026-12-16 that rejected three correct renders. The clip library is the pool those
 * renders draw from, so the screen runs once per clip here, on a runner that has ffmpeg, and the
 * render reads the stored verdict instead of re-litigating it. Selection asks for verdict=clean, so a
 * newly approved clip waits one cycle rather than rejecting a render.
 *
 * It reports every run, including a run that screened nothing: a silent job that stops running is
 * the failure this repo keeps meeting. One line, with the count and the ids.
 *
 *   node --conditions=react-server --import tsx scripts/screen-clip-library-text.ts
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { supabaseServerAdminRequest } from "../src/lib/supabase/admin-rest";
import { detectBurnedInText, type TextArtifactFrame } from "../src/features/videos/services/video-text-artifact-detection";

const run = promisify(execFile);
const SAMPLES = 20;

type PendingClip = { id: string; title: string; video_url: string; duration_seconds: number };

async function sampleFrames(file: string, durationSeconds: number, temp: string): Promise<TextArtifactFrame[]> {
  const frames: TextArtifactFrame[] = [];
  for (let index = 0; index < SAMPLES; index += 1) {
    const timestamp = Number(((durationSeconds * (index + 0.5)) / SAMPLES).toFixed(3));
    const out = path.join(temp, "f.gray");
    await run("ffmpeg", [
      "-v", "error", "-ss", String(timestamp), "-i", file, "-frames:v", "1",
      "-vf", "scale=96:54:force_original_aspect_ratio=decrease,pad=96:54:(ow-iw)/2:(oh-ih)/2,format=gray",
      "-pix_fmt", "gray", "-f", "rawvideo", out, "-y",
    ], { maxBuffer: 1 << 20 });
    const raw = await readFile(out);
    if (raw.byteLength !== 96 * 54) continue;
    frames.push({ timeSeconds: timestamp, width: 96, height: 54, pixels: Array.from(raw) });
  }
  return frames;
}

async function main() {
  const pending = await supabaseServerAdminRequest<PendingClip[]>(
    "/rest/v1/video_clip_library?status=eq.approved&text_screen_verdict=is.null" +
      "&select=id,title,video_url,duration_seconds&order=created_at.asc&limit=25",
  );
  const rows = pending ?? [];
  const screened: string[] = [];
  const temp = await mkdtemp(path.join(tmpdir(), "clip-screen-"));
  try {
    for (const clip of rows) {
      const file = path.join(temp, "clip.mp4");
      try {
        await run("curl", ["-sS", "-m", "120", "-o", file, clip.video_url]);
        const frames = await sampleFrames(file, Number(clip.duration_seconds), temp);
        if (frames.length === 0) {
          console.log(`[clip-screen] ${clip.id} produced no readable frames; left unscreened.`);
          continue;
        }
        const report = detectBurnedInText(frames, { mode: "provider" });
        const flagged = report.framesWithText;
        const verdict = flagged === 0 ? "clean" : "flagged";
        await supabaseServerAdminRequest(
          `/rest/v1/video_clip_library?id=eq.${encodeURIComponent(clip.id)}&text_screen_verdict=is.null`,
          {
            method: "PATCH",
            headers: { Prefer: "return=minimal" },
            body: JSON.stringify({
              text_screen_verdict: verdict,
              text_screen_frames_flagged: flagged,
              text_screen_frames_sampled: frames.length,
              text_screen_score: Number(report.worstScore.toFixed(4)),
              text_screen_screened_at: new Date().toISOString(),
              text_screen_note:
                verdict === "clean"
                  ? "Screened by the scheduled pass: no lettering-shaped band in any sampled frame."
                  : "Screened by the scheduled pass: the shape screen flagged this clip. Inspect the frames before relying on it - on our own clay footage the screen reads texture as lettering.",
            }),
            timeoutMs: 12000,
          },
        );
        screened.push(`${clip.id}:${verdict}(${flagged}/${frames.length})`);
      } catch (error) {
        console.error(`[clip-screen] ${clip.id} could not be screened:`, error);
      } finally {
        await rm(file, { force: true });
      }
    }
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
  // One line, every run, including a run that found nothing to do.
  console.log(
    `[clip-screen] run complete: ${screened.length} screened of ${rows.length} awaiting a verdict` +
      (screened.length ? `; ${screened.join(", ")}` : "; nothing was awaiting a verdict"),
  );
}

main().catch((error) => {
  console.error("[clip-screen] run failed:", error);
  process.exit(1);
});
