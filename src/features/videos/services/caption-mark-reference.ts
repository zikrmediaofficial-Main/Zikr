import type { MarkLayout } from "./caption-mark-attachment";

/**
 * Where the marks sit on the Quran caption face, verified by eye on the frames they came from.
 *
 * These are the references the render path measures probe frames against. There are two verses
 * because one was not enough. On 2026-12-14 a Quran verse published with every diacritic detached
 * while this check was green, because the only verse it measured was calibrated on the shipped
 * renderer's own output: a reference read off the defect describes the defect.
 *
 * The face is Noto Naskh Bold at the Quran preset's size, which is the face and weight every
 * published video on the channel already has. The defect was never the face: it was the shaping
 * mode. Drawn through `ass=` with `shaping=complex` this face seats every mark on its letter;
 * drawn through ffmpeg's `subtitles` filter, which forces SIMPLE shaping, the same face lays the
 * marks out in a row. Every entry here is read from a frame drawn the first way:
 *
 * - `naskh-bold-attached.png`, the probe's own verse (108:1).
 * - `naskh-bold-3017-attached.png`, 30:17.
 *
 * Both are drawn by `scripts/make-caption-mark-fixtures.mjs fixed` with the composition's own
 * style block: Noto Naskh Arabic, size 64, Bold 1, at the preset's position. The frames that must
 * be refused are kept beside them: `naskh-bold-1081-simple.png` and `naskh-bold-3017-simple.png`
 * (the same face and weight through SIMPLE shaping) and `naskh-detached.png` (plain Naskh, the
 * frame that shipped the defect). The Amiri frames stay in the directory as the record of the
 * detour: `amiri-attached.png` and `amiri-3017-attached.png` were the previous references.
 *
 * Read the frame before trusting the numbers. A reference read from a frame whose marks are in a
 * row describes the defect, and a reference read from a different face describes that face.
 *
 * Coordinates are pixels in the 1080x1920 probe frame; `markLayout` normalises them by the letter
 * band's height before comparing, so the same reference survives a resize.
 */
export type CaptionMarkReference = {
  /** The text this layout was read from. The probe draws exactly this text to compare against it. */
  text: string;
  /** The fixture the coordinates came from, and the renderer that produced it. */
  source: string;
  layout: MarkLayout;
};

/** 108:1, the probe's own verse. */
const VERSE_108_1: CaptionMarkReference = {
  text: "إِنَّا أَعْطَيْنَاكَ الْكَوْثَرَ",
  source: "naskh-bold-attached.png",
  layout: {
    letters: { x0: 414, x1: 655, y0: 972, y1: 1003 },
    marks: [
      { x: 421.5, y: 972 },
      { x: 434, y: 968.5 },
      { x: 434.5, y: 976 },
      { x: 449.5, y: 972.5 },
      { x: 461.5, y: 971 },
      { x: 478.5, y: 966.5 },
      { x: 511.5, y: 977 },
      { x: 512.5, y: 984.5 },
      { x: 541.5, y: 974 },
      { x: 542, y: 980 },
      { x: 552, y: 1002 },
      { x: 554.5, y: 976.5 },
      { x: 557.5, y: 1001.5 },
      { x: 575.5, y: 971 },
      { x: 595.5, y: 971 },
      { x: 611.5, y: 960 },
      { x: 612, y: 966.5 },
      { x: 641.5, y: 965 },
      { x: 641.5, y: 968.5 },
      { x: 642, y: 976 },
      { x: 652.5, y: 1007 },
      { x: 653, y: 1002.5 },
    ],
  },
};

/**
 * 30:17, «فَسُبْحَانَ اللَّهِ حِينَ تَمْسُونَ». On the renderer that shipped, this text draws 16 of
 * its 27 marks away from these positions; 108:1 draws 18 of 31 away from its own.
 */
const VERSE_30_17: CaptionMarkReference = {
  text: "فَسُبْحَانَ اللَّهِ حِينَ تَمْسُونَ",
  source: "naskh-bold-3017-attached.png",
  layout: {
    letters: { x0: 368, x1: 700, y0: 972, y1: 1006 },
    marks: [
      { x: 375.5, y: 978 },
      { x: 375.5, y: 984.5 },
      { x: 419.5, y: 973.5 },
      { x: 441, y: 974 },
      { x: 450.5, y: 977 },
      { x: 452.5, y: 969.5 },
      { x: 455.5, y: 976.5 },
      { x: 476.5, y: 978 },
      { x: 477, y: 984.5 },
      { x: 493.5, y: 1002 },
      { x: 498.5, y: 1001.5 },
      { x: 514, y: 1002.5 },
      { x: 544.5, y: 1003 },
      { x: 556, y: 966 },
      { x: 556.5, y: 970 },
      { x: 600.5, y: 978 },
      { x: 601, y: 984.5 },
      { x: 634.5, y: 972 },
      { x: 654.5, y: 974.5 },
      { x: 655, y: 1002 },
      { x: 672.5, y: 973.5 },
      { x: 693.5, y: 967.5 },
      { x: 694, y: 974 },
    ],
  },
};

/**
 * Every verse the Quran caption path is measured on. Both are asserted: a renderer can pass one
 * and fail the other, and the shipped one does exactly that.
 */
export const QURAN_CAPTION_MARK_REFERENCES: CaptionMarkReference[] = [VERSE_108_1, VERSE_30_17];

/**
 * The verified mark layouts for a caption family, or null when nobody has verified that face.
 *
 * A family with no reference is not "probably fine": it is a face whose marks nobody has looked
 * at, and the Quran render path refuses to draw scripture in one. Adding a face means rendering
 * both verses in it, looking at the frames, and adding the layouts here.
 */
export function captionMarkReferencesFor(family: string): CaptionMarkReference[] | null {
  return family === "Noto Naskh Arabic" ? QURAN_CAPTION_MARK_REFERENCES : null;
}
