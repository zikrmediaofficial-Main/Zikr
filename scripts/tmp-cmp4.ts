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
const loc = gray("/tmp/localframes/q_local_only.png");
const mas = gray("/tmp/localframes/q_master_only.png");
const L = markLayout(loc)!, M = markLayout(mas)!;
console.log("local-only marks", L.marks.length, "letters", JSON.stringify(L.letters));
console.log("master-only marks", M.marks.length, "letters", JSON.stringify(M.letters));
console.log("local vs master (only-amiri fontsdir):", JSON.stringify(compareMarkLayout(loc, M)));
console.log("master vs local:", JSON.stringify(compareMarkLayout(mas, L)));
