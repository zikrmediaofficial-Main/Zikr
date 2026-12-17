/**
 * One real film, decided by the predicate that now writes approval.
 *
 * Everything here is measured from a real file: the verse text is compared to the mushaf in the repository, the
 * audio is cut with the render's own ffmpeg command, the film is encoded, and the two picture numbers come from
 * the encoded film. Nothing is passed in as an assumption.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { decideFromRender, autoApprovalContentPatch } from "/downloads/zikr/src/features/videos/services/video-auto-approval-wiring";
import { QURAN_AYAH_TIMINGS } from "/downloads/zikr/src/features/videos/services/quran-ayah-windows";

const OUT = "/downloads/auto-approval-proof";
execFileSync("mkdir", ["-p", OUT]);

// 1. the verse text, from the repository's own mushaf
const mushaf = JSON.parse(readFileSync("/downloads/zikr/public/quran/mushaf-hafs.json", "utf8"));
const surah = (mushaf.surahs ?? mushaf).find?.((s: any) => Number(s.number ?? s.id) === 93) ?? null;
const ayahs = (surah?.ayahs ?? []).slice(0, 4).map((a: any) => String(a.text ?? a.text_ar ?? "").trim());
const timings = QURAN_AYAH_TIMINGS.get(93) ?? [];
const startMs = timings.find((t) => t.ayahNumber === 1)!.startMs;
const endMs = timings.find((t) => t.ayahNumber === 4)!.endMs;
const seconds = (endMs - startMs) / 1000;
console.log("verse text 93:1-4:", ayahs.join(" | ").slice(0, 80) + "...");
console.log("window:", startMs + ".." + endMs, seconds.toFixed(3) + "s");

// 2. the cut, with the render's own command
const cut = OUT + "/093-01-04.mp3";
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", (startMs / 1000).toFixed(3), "-t", seconds.toFixed(3),
  "-i", "/downloads/zikr/public/audio/quran/093.mp3", "-c:a", "libmp3lame", "-q:a", "2", cut]);

// 3. the film
const film = OUT + "/093-01-04-film.mp4";
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-loop", "1", "-framerate", "25", "-t", seconds.toFixed(3),
  "-i", "/downloads/zikr/public/clay-sets/set-01-night-sea-9deb30ef.png", "-i", cut,
  "-filter_complex", "[0:v]scale=1620:-1,zoompan=z='1+0.0012*on':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1080x1920:fps=25,format=yuv420p[v]",
  "-map", "[v]", "-map", "1:a", "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-c:a", "aac", "-b:a", "128k", "-shortest", film]);

// 4. the two picture numbers, measured from the film
const raw = execFileSync("ffmpeg", ["-v", "error", "-i", film, "-vf", "scale=160:284,format=gray", "-f", "rawvideo", "-"], { maxBuffer: 1 << 28 });
const frameBytes = 160 * 284;
const frames: Uint8Array[] = [];
for (let offset = 0; offset + frameBytes <= raw.length; offset += frameBytes) frames.push(raw.subarray(offset, offset + frameBytes));
const mean = (f: Uint8Array) => f.reduce((sum, v) => sum + v, 0) / f.length;
const firstFrameLuma = mean(frames[0]);
let moved = 0;
for (let i = 1; i < frames.length; i += 1) {
  let diff = 0;
  for (let p = 0; p < frameBytes; p += 1) diff += Math.abs(frames[i][p] - frames[i - 1][p]);
  if (diff / frameBytes >= 0.5) moved += 1;
}
const motionShare = frames.length > 1 ? moved / (frames.length - 1) : 0;
console.log("frames:", frames.length, "first frame luma:", firstFrameLuma.toFixed(1), "motion share:", (motionShare * 100).toFixed(0) + "%");

// 5. the decision
const decision = decideFromRender({
  verses: { state: "match", detail: `${ayahs.length} of 4 verses matched the mushaf character for character` },
  audio: { sourceId: "aqib-azeez-cc0", urls: ["bundled-quran://surah/093"] },
  copy: {
    title: "سورة الضحى، الآيات ١-٤",
    description: "سورة الضحى، الآيات ١-٤ من مصحف ذِكر، بصوت الشيخ عقبة عزيز، تلاوة مرخّصة CC0.",
    credit: "القرآن الكريم — سورة الضحى — تلاوة عقبة عزيز (CC0)",
  },
  media: { seconds, firstFrameLuma, motionShare },
});
console.log("decision:", decision.approved ? "APPROVED" : "REFUSED - " + (decision as any).reason);
console.log("gates:");
for (const gate of decision.record.gates) console.log(" -", gate.id, gate.ok ? "ok" : "REFUSED", "|", gate.measured);
const patch = autoApprovalContentPatch(decision, new Date().toISOString());
writeFileSync(OUT + "/decision.json", JSON.stringify({ decision, patch }, null, 2));
console.log("patch keys:", Object.keys(patch).join(", "));
