/**
 * Render one caption frame per category, with the renderer this job actually loads.
 *
 *   pnpm exec tsx scripts/render-caption-category-frames.ts /tmp/caption-frames
 *
 * The mark probe is the thing that was wrong once already, so this does not reuse it. It takes the
 * composition the real worker resolves for each category - same family, same verse size, same
 * outline and caption style, same `fontsdir` - and draws the Verse style with ffmpeg's subtitles
 * filter, one frame per category. Look at every frame before anything publishes: the frames are the
 * evidence, and a list of green checks was the thing that shipped a detached verse.
 *
 * What this does not cover: the rest of the composition (panels, background, end card) and the
 * encode. It answers one question, per category, in the face that category draws with: are the
 * marks on their letters?
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { resolveVideoComposition } from "../src/features/videos/services/video-composition";

const CAPTION_SHAPING = ":shaping=complex";

const WIDTH = 1080;
const HEIGHT = 1920;
const outDir = process.argv[2] || "/tmp/caption-frames";

const SAMPLES: Array<{ name: string; category: string; audience?: string; text: string }> = [
  { name: "quran", category: "quran", text: "فَسُبْحَانَ اللَّهِ حِينَ تَمْسُونَ وَحِينَ تُصْبِحُونَ" },
  { name: "adhkar", category: "adhkar", text: "بِسْمِ اللَّهِ الَّذِي لَا يَضُرُّ مَعَ اسْمِهِ شَيْءٌ" },
  { name: "hadith", category: "hadith", text: "إِنَّمَا الأَعْمَالُ بِالنِّيَّاتِ" },
  { name: "dua", category: "dua", text: "اللَّهُمَّ إِنِّي أَسْأَلُكَ العَافِيَةَ" },
  { name: "story", category: "story", text: "وَكَانَ فِي المَدِينَةِ تِسْعَةُ رَهْطٍ" },
  { name: "kids", category: "quran", audience: "kids", text: "اللَّهُ خَالِقُ كُلِّ شَيْءٍ" },
  { name: "latin", category: "quran", text: "ZIKR 108:1 - Al-Kawthar" },
];

function assFor(family: string, size: number, bold: number, captionStyle: string, text: string): string {
  const borderStyle = captionStyle === "boxed" ? 3 : 1;
  const outline = captionStyle === "minimal" ? 1 : 3;
  const shadow = captionStyle === "minimal" ? 1 : 2;
  const back = captionStyle === "boxed" ? "&H9007110E" : "&H9A07110E";
  return [
    "[Script Info]",
    "ScriptType: v4.00+",
    "PlayResX: " + WIDTH,
    "PlayResY: " + HEIGHT,
    "WrapStyle: 2",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    "Style: Verse," + family + "," + size + ",&H00FFFFFF,&H00000000,&H00101513," + back +
      "," + bold + ",0,0,0,100,100,0,0," + borderStyle + "," + outline + "," + shadow + ",5,100,100,190,1",
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    "Dialogue: 1,0:00:00.00,0:00:10.00,Verse,,0,0,0,,{\\fad(0,0)\\an5\\pos(" +
      WIDTH / 2 + "," + Math.round(HEIGHT * 0.515) + ")}" + text,
    "",
  ].join("\n");
}

mkdirSync(outDir, { recursive: true });
const rows: string[] = [];
for (const sample of SAMPLES) {
  const composition = resolveVideoComposition({
    category: sample.category,
    audience: sample.audience,
    seed: "caption-category-check",
    width: WIDTH,
    height: HEIGHT,
  });
  const assPath = path.join(outDir, sample.name + ".ass");
  const pngPath = path.join(outDir, sample.name + ".png");
  writeFileSync(assPath, assFor(composition.fontFamily, composition.bodyFontSize, composition.captionBold, composition.captionStyle, sample.text), "utf8");
  execFileSync("ffmpeg", [
    "-v", "error", "-y",
    "-f", "lavfi", "-i", "color=c=0x101010:s=" + WIDTH + "x" + HEIGHT + ":d=0.1",
    // ass= rather than subtitles=, and shaping=complex: ffmpeg 8.0.1 exposes the shaping option on
    // the ass filter only, and its subtitles filter forces simple shaping, which is what draws every
    // diacritic detached from its letter. Both filters share init(), so fontsdir works the same.
    "-vf", "ass=filename=" + assPath + ":fontsdir=public/fonts" + CAPTION_SHAPING,
    "-frames:v", "1", pngPath,
  ]);
  rows.push([sample.name, sample.category, sample.audience ?? "general", composition.fontFamily, composition.bodyFontSize, pngPath].join("\t"));
  console.log("rendered " + pngPath + " (" + sample.name + ", " + composition.fontFamily + " " + composition.bodyFontSize + "px)");
}
console.log("\ncategory\tpreset\taudience\tface\tsize\tframe");
for (const row of rows) console.log(row);
console.log("\nLook at every frame. A green check is not evidence; the pixels are.");
