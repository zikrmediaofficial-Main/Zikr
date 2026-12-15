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
  /**
   * The size the reference frame was drawn at, in the preset's units.
   *
   * The probe must draw at this size, not at the composition's. Mark attachment is a shaping
   * property: HarfBuzz seats a mark on its letter and libass scales the result, so a face that
   * attaches at 64 attaches at 48. What does not survive the change is the measurement - mark
   * centroids quantise to whole pixels, and a band height of 26px at 64 is 20px at 48, so the
   * same physical offset reads as a bigger share of the band. Measured on 2026-12-15: the 30:17
   * reference against its own frame at 64 reports 0 of 28 marks moved; the same face and weight
   * at the adhkar preset's 58 reports 5 of 28 at worst 0.169, which is quantisation, not
   * detachment. Comparing across sizes is how a correct render gets refused.
   */
  size: number;
  /** The fixture the coordinates came from, and the renderer that produced it. */
  source: string;
  layout: MarkLayout;
};

/** 108:1, the probe's own verse. */
const VERSE_108_1: CaptionMarkReference = {
  text: "إِنَّا أَعْطَيْنَاكَ الْكَوْثَرَ",
  source: "naskh-bold-attached.png",
  size: 64,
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
  size: 64,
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
 * The same two verses in Noto Naskh Arabic at REGULAR weight.
 *
 * Every non-Quran Arabic category on the channel - adhkar, hadith, dua, story - is drawn in this
 * family at regular weight (`video-composition.ts`: `captionBold` is 1 only for the Quran face).
 * Regular and bold are different fonts: the same verse is laid out over different advances, so a
 * mark that sits on its letter in bold sits at a different pixel in regular. Reading the bold
 * references against a regular frame reports marks that moved because the face changed.
 *
 * On 2026-12-15 that is exactly what the gate did: it asked for references by family alone, drew
 * the probe at the composition's own weight, and refused every adhkar render in the queue with
 * "13 of 28 marks detached". Nothing was detached. The measurement was comparing two faces.
 *
 * Read from `naskh-regular-attached.png` (108:1) and `naskh-regular-3017-attached.png` (30:17),
 * both drawn by `scripts/make-caption-mark-fixtures.mjs fixed` - Noto Naskh Arabic, size 64,
 * Bold 0, `shaping=complex`, the preset's position - and looked at: every mark on its letter.
 */
const VERSE_108_1_REGULAR: CaptionMarkReference = {
  text: "إِنَّا أَعْطَيْنَاكَ الْكَوْثَرَ",
  source: "naskh-regular-attached.png",
  size: 64,
  layout: {
    letters: { x0: 440, x1: 625, y0: 980, y1: 1006 },
    marks: [
      { x: 446.5, y: 982 },
      { x: 459, y: 984 },
      { x: 459.5, y: 978 },
      { x: 471.5, y: 980.5 },
      { x: 483.5, y: 979 },
      { x: 495.5, y: 975 },
      { x: 504, y: 990 },
      { x: 521.5, y: 985 },
      { x: 521.5, y: 991.5 },
      { x: 544.5, y: 983 },
      { x: 545, y: 988.5 },
      { x: 552.5, y: 1005 },
      { x: 555.5, y: 985 },
      { x: 557.5, y: 1004 },
      { x: 573.5, y: 980 },
      { x: 587, y: 980 },
      { x: 599.5, y: 969 },
      { x: 599.5, y: 974.5 },
      { x: 600, y: 990 },
      { x: 622.5, y: 975 },
      { x: 622.5, y: 978.5 },
      { x: 622.5, y: 984.5 },
      { x: 631, y: 990 },
      { x: 631.5, y: 1006 },
      { x: 631.5, y: 1010 },
    ],
  },
};

const VERSE_30_17_REGULAR: CaptionMarkReference = {
  text: "فَسُبْحَانَ اللَّهِ حِينَ تَمْسُونَ",
  source: "naskh-regular-3017-attached.png",
  size: 64,
  layout: {
    letters: { x0: 418, x1: 671, y0: 981, y1: 1008 },
    marks: [
      { x: 406.5, y: 986 },
      { x: 406.5, y: 991 },
      { x: 407, y: 1001 },
      { x: 442, y: 983.5 },
      { x: 443, y: 980.5 },
      { x: 458.5, y: 980 },
      { x: 468.5, y: 985 },
      { x: 470.5, y: 979 },
      { x: 473, y: 985 },
      { x: 491, y: 986 },
      { x: 491, y: 991 },
      { x: 504.5, y: 1005 },
      { x: 509, y: 1004 },
      { x: 521.5, y: 1006 },
      { x: 546.5, y: 1006 },
      { x: 556.5, y: 972 },
      { x: 556.5, y: 975.5 },
      { x: 572, y: 990 },
      { x: 590.5, y: 986 },
      { x: 591, y: 991 },
      { x: 592, y: 1001.5 },
      { x: 618.5, y: 981 },
      { x: 634.5, y: 983 },
      { x: 634.5, y: 1005 },
      { x: 650, y: 983.5 },
      { x: 651, y: 980.5 },
      { x: 665.5, y: 977 },
      { x: 665.5, y: 982 },
    ],
  },
};

export const NASKH_REGULAR_CAPTION_MARK_REFERENCES: CaptionMarkReference[] = [
  VERSE_108_1_REGULAR,
  VERSE_30_17_REGULAR,
];

/**
 * What the reference table can say about a face.
 *
 * `unverified_weight` is separate from `unverified_family` on purpose: a face verified at one
 * weight and drawn at another is not an unknown face, it is a pair nobody has read a frame of,
 * and the refusal has to say so. Measuring across weights and calling the difference a defect
 * sends the next person to the wrong bug.
 */
export type CaptionMarkLookup =
  | { status: "verified"; references: CaptionMarkReference[] }
  | { status: "unverified_weight"; family: string; bold: 0 | 1 }
  | { status: "unverified_family"; family: string };

/**
 * The verified mark layouts for a caption face and weight.
 *
 * A pair with no reference is not "probably fine": it is a face whose marks nobody has looked at,
 * and the Quran render path refuses to draw scripture in one. Adding a pair means rendering both
 * verses at that weight, looking at the frames, and adding the layouts here. The weight is a
 * required argument: there is no default, because the default is how the wrong weight gets used.
 */
export function captionMarkReferencesFor(family: string, bold: 0 | 1): CaptionMarkLookup {
  if (family === "Noto Naskh Arabic") {
    return bold === 1
      ? { status: "verified", references: QURAN_CAPTION_MARK_REFERENCES }
      : { status: "verified", references: NASKH_REGULAR_CAPTION_MARK_REFERENCES };
  }
  if (family === "Amiri") {
    // Amiri frames exist in the fixture directory, but they were read before the weight split and
    // nobody has verified either weight of it since. It is not a face the renderer draws today.
    return { status: "unverified_family", family };
  }
  return { status: "unverified_family", family };
}
