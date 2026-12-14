import type { MarkLayout } from "./caption-mark-attachment";

/**
 * Where the marks sit on the Quran caption face, verified by eye on the frames they came from.
 *
 * These are the references the render path measures probe frames against. There are two verses
 * because one was not enough. On 2026-12-14 a Quran verse published with every diacritic detached
 * while this check was green, because the only verse it measured was calibrated on the shipped
 * renderer's own output: a reference read off the defect describes the defect.
 *
 * Every entry is read from a frame drawn with `shaping=complex`, which is the mode that applies the
 * mark offsets and the mode the render path now asks for:
 *
 * - `amiri-attached.png`, the probe's own verse (108:1) through the composition's style block at the
 *   Quran preset's size, with ffmpeg's subtitles filter and `fontsdir=public/fonts`.
 * - `amiri-3017-attached.png`, 30:17 through the same style.
 *
 * The frames that must be refused are kept beside them: `amiri-1081-production.png` and
 * `amiri-3017-production.png`, the same two texts through the same style with the shaping the
 * shipped renderer used, and `naskh-detached.png`, the verse that shipped in Noto Naskh Arabic.
 * `amiri-1081-production.png` is the one that passed the old calibration and failed this one.
 *
 * `scripts/make-caption-mark-fixtures.mjs` regenerates all five. Read the frame before trusting the
 * numbers, and regenerate the attached frames with the shaping the render path uses.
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
  source: "amiri-attached.png",
  layout: {
    letters: { x0: 492, x1: 578, y0: 981, y1: 999 },
    marks: [
      { x: 472, y: 978 },
      { x: 473, y: 999 },
      { x: 478, y: 978 },
      { x: 478.5, y: 987 },
      { x: 485.5, y: 1003 },
      { x: 486, y: 977.5 },
      { x: 491.5, y: 997 },
      { x: 496, y: 978 },
      { x: 509.5, y: 977.5 },
      { x: 510.5, y: 989.5 },
      { x: 515.5, y: 991 },
      { x: 529, y: 978 },
      { x: 529.5, y: 989.5 },
      { x: 532.5, y: 990.5 },
      { x: 546, y: 978 },
      { x: 547.5, y: 989.5 },
      { x: 552.5, y: 977.5 },
      { x: 554, y: 1002.5 },
      { x: 561.5, y: 978 },
      { x: 573.5, y: 977.5 },
      { x: 582, y: 974.5 },
      { x: 583, y: 979 },
      { x: 583, y: 990 },
      { x: 594, y: 985.5 },
      { x: 598.5, y: 994 },
      { x: 600.5, y: 987.5 },
      { x: 601, y: 979 },
      { x: 601.5, y: 974 },
      { x: 606.5, y: 991.5 },
      { x: 608, y: 1003 },
      { x: 608, y: 1008.5 },
    ],
  },
};

/**
 * 30:17, «فَسُبْحَانَ اللَّهِ حِينَ تَمْسُونَ». On the renderer that shipped, this text draws 16 of
 * its 27 marks away from these positions; 108:1 draws 18 of 31 away from its own.
 */
const VERSE_30_17: CaptionMarkReference = {
  text: "فَسُبْحَانَ اللَّهِ حِينَ تَمْسُونَ",
  source: "amiri-3017-attached.png",
  layout: {
    letters: { x0: 472, x1: 627, y0: 984, y1: 1004 },
    marks: [
      { x: 460, y: 977.5 },
      { x: 460.5, y: 986.5 },
      { x: 460.5, y: 997.5 },
      { x: 464.5, y: 991.5 },
      { x: 470.5, y: 1003 },
      { x: 480.5, y: 976 },
      { x: 493, y: 977.5 },
      { x: 494, y: 985 },
      { x: 494, y: 990 },
      { x: 508, y: 997 },
      { x: 511, y: 978 },
      { x: 512.5, y: 990 },
      { x: 520, y: 1003 },
      { x: 530, y: 1008.5 },
      { x: 548, y: 1004.5 },
      { x: 554, y: 979 },
      { x: 554, y: 983.5 },
      { x: 563.5, y: 991.5 },
      { x: 578, y: 978 },
      { x: 578.5, y: 986.5 },
      { x: 579.5, y: 995 },
      { x: 594, y: 978 },
      { x: 605.5, y: 977.5 },
      { x: 606.5, y: 1003.5 },
      { x: 614.5, y: 976 },
      { x: 624, y: 977.5 },
      { x: 624.5, y: 986.5 },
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
  return family === "Amiri" ? QURAN_CAPTION_MARK_REFERENCES : null;
}
