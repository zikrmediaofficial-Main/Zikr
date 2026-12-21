import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { resolveVideoComposition } from "../../src/features/videos/services/video-composition";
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
for (const plate of ["plate1", "plate2"]) {
  const png = `${OUT}/${plate}-caption.png`;
  execFileSync("ffmpeg", ["-y","-v","error","-loop","1","-i",`${OUT}/${plate}.png`,"-vf",
    `scale=${W}:${H},ass=filename=${OUT}/a.ass:fontsdir=${fonts}:shaping=complex`,"-frames:v","1",png]);
  const gray = execFileSync("ffmpeg", ["-v","error","-nostdin","-i",png,"-f","rawvideo","-pix_fmt","gray","-"],{maxBuffer:256*1024*1024});
  const g = new Uint8Array(gray);
  // Row medians: a backing box shows as a band of rows whose median is far below the plate's.
  const med: number[] = [];
  for (let y = 0; y < H; y++) {
    const vals: number[] = [];
    for (let x = 0; x < W; x += 4) vals.push(g[y*W+x]);
    vals.sort((a,b)=>a-b); med.push(vals[Math.floor(vals.length/2)]);
  }
  const plateMedian = [...med].sort((a,b)=>a-b)[Math.floor(H/2)];
  const dark = med.map((v,i)=>[i,v] as [number,number]).filter(([,v])=>v < plateMedian - 25).map(([i])=>i);
  const bands: string[] = [];
  for (let i=0;i<dark.length;) { let j=i; while (j+1<dark.length && dark[j+1]===dark[j]+1) j++; if (j-i+2>=8) bands.push(`${dark[i]}-${dark[j]}`); i=j+1; }
  console.log(plate, "plateMedian", plateMedian, "box bands:", bands.join(",") || "none");
}
