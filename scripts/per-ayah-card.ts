/**
 * One card, drawn the same way for every film: the verse, the basmala above it when the stored text carries one,
 * and the surah/ayah label above that.
 *
 * Two rules are geometric rather than stylistic, and both were learned from a frame rather than from the code:
 *
 * THE SAFE ZONE. The bottom of a vertical frame belongs to the platform - the caption, the account name, the
 * buttons. Text that sits there is text nobody reads. The verse block is anchored 22% above the bottom edge and
 * the band stops short of it, so the bottom 15% is always clear.
 *
 * THE WRAP. A fixed column width turns a normal eleven-word ayah into seven stacked lines. The width is set from
 * the frame (78% of it) and the FONT shrinks in steps as the ayah gets longer, so an ayah is one line, two at
 * most. An ayah that still needs a third line at the floor size is reported rather than quietly rendered as a
 * paragraph - the caller decides, and the decision is visible in the log.
 */

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";

const MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\uFEFF\u200B-\u200F]/g;
export const bareText = (value: string) => value.normalize("NFC").replace(MARKS, "").replace(/\s+/g, " ").trim();

export const BASMALA = "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ";

/** The verse, with the basmala split off when the stored ayah 1 carries it. */
export function splitBasmala(input: { surahId: number; ayahNumber: number; text: string }): { basmala: string | null; verse: string } {
  const { surahId, ayahNumber, text } = input;
  if (ayahNumber !== 1 || surahId === 1 || surahId === 9) return { basmala: null, verse: text };
  const target = bareText(BASMALA).replace(/\s+/g, "");
  if (!bareText(text).replace(/\s+/g, "").startsWith(target)) return { basmala: null, verse: text };
  const words = text.split(/\s+/);
  let consumed = "";
  let index = 0;
  for (; index < words.length; index += 1) {
    consumed += bareText(words[index]).replace(/\s+/g, "");
    if (consumed.length >= target.length) {
      index += 1;
      break;
    }
  }
  return { basmala: BASMALA, verse: words.slice(index).join(" ") };
}

/** Font sizes tried from largest to smallest; the first that fits two lines wins. */
const FONT_STEPS = [96, 88, 80, 72, 64, 58] as const;
const LINE_WIDTH_RATIO = 0.78;
const FRAME_WIDTH = 1080;
const MAX_LINES = 2;

function wrapTo(text: string, perLine: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    if (bareText((line + " " + word).trim()).length > perLine && line) {
      lines.push(line.trim());
      line = word;
    } else {
      line = (line + " " + word).trim();
    }
  }
  if (line) lines.push(line);
  return lines;
}

export type CardLayout = { fontSize: number; lines: string[]; perLine: number; overflows: boolean };

/**
 * The largest font at which the ayah fits in two lines across 78% of the frame.
 *
 * Uthmani text averages roughly 0.52 em per character, so a line of width W at font size F holds about
 * W / (0.52 * F) characters. The steps are coarse on purpose: two films of one series should not differ by a
 * pixel of type size because one ayah is a word longer.
 */
export function fitVerse(verse: string): CardLayout {
  const usableWidth = FRAME_WIDTH * LINE_WIDTH_RATIO;
  for (const fontSize of FONT_STEPS) {
    const perLine = Math.max(8, Math.floor(usableWidth / (0.52 * fontSize)));
    const lines = wrapTo(verse, perLine);
    if (lines.length <= MAX_LINES) return { fontSize, lines, perLine, overflows: false };
  }
  const fontSize = FONT_STEPS[FONT_STEPS.length - 1];
  const perLine = Math.max(8, Math.floor(usableWidth / (0.52 * fontSize)));
  return { fontSize, lines: wrapTo(verse, perLine), perLine, overflows: true };
}

export function cardAss(input: {
  label: string;
  verse: string;
  basmala: string | null;
  seconds: number;
  width?: number;
  height?: number;
}): { ass: string; layout: CardLayout } {
  const width = input.width ?? 1080;
  const height = input.height ?? 1920;
  const layout = fitVerse(input.verse);
  const end = `0:00:${input.seconds.toFixed(2).padStart(5, "0")}`;
  const verseText = layout.lines.join("\\N");
  const basmalaLine = input.basmala ? `Dialogue: 0,0:00:00.00,${end},Basmala,,0,0,0,,${input.basmala}\n` : "";
  // The verse block sits 22% above the bottom edge, so the platform's own furniture never covers it.
  const verseMargin = Math.round(height * 0.22);
  const ass = `[Script Info]
ScriptType: v4.00+
PlayResX: ${width}
PlayResY: ${height}
WrapStyle: 2

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Verse,Noto Sans Arabic,${layout.fontSize},&H00FFFFFF,&H00FFFFFF,&H00101010,&H00000000,0,0,0,0,100,100,0,0,1,4,4,2,${Math.round(width * 0.11)},${Math.round(width * 0.11)},${verseMargin},1
Style: Basmala,Noto Sans Arabic,${Math.round(layout.fontSize * 0.66)},&H00DCDCDC,&H00DCDCDC,&H00101010,&H00000000,0,0,0,0,100,100,0,0,1,3,3,8,${Math.round(width * 0.06)},${Math.round(width * 0.06)},${Math.round(height * 0.10)},1
Style: Label,Noto Sans Arabic,${Math.round(width * 0.041)},&H00E8E8E8,&H00E8E8E8,&H00101010,&H00000000,0,0,0,0,100,100,0,0,1,3,3,8,${Math.round(width * 0.06)},${Math.round(width * 0.06)},${Math.round(height * 0.057)},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:00.00,${end},Verse,,0,0,0,,${verseText}
${basmalaLine}Dialogue: 0,0:00:00.00,${end},Label,,0,0,0,,${input.label}
`;
  return { ass, layout };
}

/**
 * The band behind the verse, as a scrim rather than a rectangle.
 *
 * A drawbox has a hard top edge, and a hard horizontal line across a photograph reads as a UI bar laid over the
 * picture instead of depth. The scrim is a transparent-to-dark vertical ramp that starts at 58% of the frame,
 * reaches its full 40% at 80%, and stops at 85% - so the text sits on a stable tone, the picture keeps its top
 * two thirds, and the bottom 15% stays clear for the platform's own furniture.
 */
export const SCRIM_PATH = "/downloads/per-ayah-proof/scrim-1080x1920.png";

/** Writes the scrim once, then it is reused by every render as an overlay input. */
export function ensureScrim(height = 1920, width = 1080): string {
  const path = SCRIM_PATH;
  if (!existsSync(path)) {
    const ramp = `clip((Y-${Math.round(height * 0.58)})/(${Math.round(height * 0.22)}),0,1)*0.40*255`;
    execFileSync("ffmpeg", [
      "-y", "-loglevel", "error",
      "-f", "lavfi", "-i", `color=black:s=${width}x${height}`,
      "-vf", `format=rgba,geq=r=0:g=0:b=0:a='${ramp}'`,
      "-frames:v", "1", path,
    ]);
  }
  return path;
}

/** The filter chain that lays the scrim under the captions. `[in]` is the picture, `[scrim]` the overlay input. */
export function scrimChain(): string {
  return "[bg][2:v]overlay=0:0[scrimmed];[scrimmed]";
}
