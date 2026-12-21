import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { resolveVideoComposition } from "../../src/features/videos/services/video-composition";
import { fullFrameScrimBoxes, lookForFilmShape, clipSafeBand } from "../../src/features/videos/services/full-frame-look";
import { measureClipTextRows } from "../../src/features/videos/services/clip-text-band-gate";
import { makeAss } from "../jobs/template-video-automation";

const W = 1080, H = 1920, OUT = "/tmp/clipband";
const dhikr = "سُبْحَانَ اللَّهِ وَبِحَمْدِهِ سُبْحَانَ اللَّهِ الْعَظِيمِ";
const reference = "صحيح مسلم ٢٧٢٦ — باب التسبيح";
const composition = resolveVideoComposition({ category: "adhkar", audience: "general", seed: "band-proof", width: W, height: H });
const ass = makeAss(dhikr, reference, "https://zikrmediaofficial.dpdns.org/adhkar", null, 10, 10, composition,
  "adhkar", "general", "band-proof", "balanced", undefined, { id: "band-proof", content: { text: dhikr } }, 300);
mkdirSync(OUT, { recursive: true });
writeFileSync(path.join(OUT, "a.ass"), ass, "utf8");
const fonts = path.join(process.cwd(), "public/fonts");
const look = lookForFilmShape({ width: W, height: H, durationSeconds: 10 });
const scrim = fullFrameScrimBoxes({ width: W, height: H, look: look.clip ? look : { ...look, clip: true } as any });
console.log("clip look:", look.clip, "scrim boxes:", scrim.length, "band:", JSON.stringify(clipSafeBand(H)));
for (const plate of ["plate1", "plate2"]) {
  const withText = `${OUT}/${plate}-scrim.png`, without = `${OUT}/${plate}-scrim-notext.png`;
  const base = `scale=${W}:${H}`;
  execFileSync("ffmpeg", ["-y","-v","error","-loop","1","-i",`${OUT}/${plate}.png`,"-vf",
    [base, ...scrim, `ass=filename=${OUT}/a.ass:fontsdir=${fonts}:shaping=complex`].join(","), "-ss","6","-frames:v","1", withText]);
  execFileSync("ffmpeg", ["-y","-v","error","-loop","1","-i",`${OUT}/${plate}.png`,"-vf",
    [base, ...scrim].join(","), "-ss","6","-frames:v","1", without]);
  for (const [label, file] of [["with caption", withText], ["scrim only", without]] as const) {
    const gray = execFileSync("ffmpeg", ["-v","error","-nostdin","-i",file,"-f","rawvideo","-pix_fmt","gray","-"],{maxBuffer:256*1024*1024});
    const rows = measureClipTextRows({ width: W, height: H, gray: new Uint8Array(gray) });
    console.log(plate, label, JSON.stringify(rows));
  }
}
