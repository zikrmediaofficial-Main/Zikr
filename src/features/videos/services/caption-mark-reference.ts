import type { MarkLayout } from "./caption-mark-attachment";

/**
 * Where the marks sit on the Quran caption face, verified by eye on the frames they came from.
 *
 * These are the references the render path measures probe frames against. There are two of them
 * because one was not enough: the first verse, 108:1, renders acceptably in Amiri on a libass that
 * drops mark offsets, and on 2026-12-14 it was the only verse anyone measured. A real verse went
 * out with every diacritic detached while this check was green. 30:17 is the verse that shows it.
 *
 * Each entry names the fixture its coordinates were read from:
 *
 * - `amiri-attached.png`, the probe's own verse (108:1) through the composition's style block at
 *   the Quran preset's size, with ffmpeg's subtitles filter and `fontsdir=public/fonts`.
 * - `amiri-3017-attached.png`, 30:17 through the same style, rendered by a libass that applies the
 *   mark offsets. `amiri-3017-production.png` is the same text through the same style on the
 *   shipped renderer, and it is the frame that must be refused.
 *
 * `scripts/make-caption-mark-fixtures.mjs` regenerates all four frames. Read the fixture before
 * trusting the numbers, and regenerate the attached frames on the renderer that will draw them:
 * a reference read off the shipped renderer describes the defect, not the fix.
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

/** 108:1, the probe's own verse. It passes on the shipped renderer, which is why it was not enough. */
const VERSE_108_1: CaptionMarkReference = {
  text: "إِنَّا أَعْطَيْنَاكَ الْكَوْثَرَ",
  source: "amiri-attached.png",
  layout: {
    letters: { x0: 485, x1: 577, y0: 981, y1: 1005 },
    marks: [
      { x: 475.5, y: 1003.5 },
      { x: 479, y: 978 },
      { x: 481.5, y: 997 },
      { x: 483, y: 989 },
      { x: 488, y: 977.5 },
      { x: 499, y: 978 },
      { x: 511.5, y: 977.5 },
      { x: 513.5, y: 991.5 },
      { x: 528, y: 989.5 },
      { x: 529, y: 978 },
      { x: 530.5, y: 998 },
      { x: 535, y: 988.5 },
      { x: 546.5, y: 989.5 },
      { x: 551, y: 977.5 },
      { x: 552, y: 1002.5 },
      { x: 557.5, y: 988 },
      { x: 561, y: 978 },
      { x: 572, y: 976.5 },
      { x: 572, y: 979 },
      { x: 581.5, y: 991.5 },
      { x: 583, y: 979 },
      { x: 596, y: 991.5 },
      { x: 598.5, y: 989.5 },
      { x: 601.5, y: 978.5 },
      { x: 603.5, y: 991 },
      { x: 604.5, y: 1003 },
      { x: 606.5, y: 1009 },
    ],
  },
};

/**
 * 30:17, «فَسُبْحَانَ اللَّهِ حِينَ تَمْسُونَ», read off a renderer that applies the mark offsets.
 * On the shipped renderer this text draws 16 of its 27 marks away from these positions.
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
