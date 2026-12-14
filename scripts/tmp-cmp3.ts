import { execFileSync } from "node:child_process";
import { readFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { markLayout, compareMarkLayout } from "../src/features/videos/services/caption-mark-attachment";
const W = 1080, H = 1920;
function gray(file: string) {
  const out = path.join(mkdtempSync(path.join(tmpdir(), "g-")), "f.gray");
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", file, "-f", "rawvideo", "-pix_fmt", "gray", out]);
  return { width: W, height: H, gray: new Uint8Array(readFileSync(out)) };
}
const local = gray("/tmp/localframes/quran.png");
const master = gray("/tmp/localframes/quran_master.png");
const ci = gray("/tmp/catf2/quran.png");
const L = markLayout(local)!, M = markLayout(master)!, C = markLayout(ci)!;
console.log("local marks", L.marks.length, "letters", JSON.stringify(L.letters));
console.log("master marks", M.marks.length, "letters", JSON.stringify(M.letters));
console.log("ci marks", C.marks.length, "letters", JSON.stringify(C.letters));
console.log("local vs master:", JSON.stringify(compareMarkLayout(local, M)));
console.log("ci vs master:", JSON.stringify(compareMarkLayout(ci, M)));
console.log("ci vs local:", JSON.stringify(compareMarkLayout(ci, L)));
console.log("master vs local:", JSON.stringify(compareMarkLayout(master, L)));
