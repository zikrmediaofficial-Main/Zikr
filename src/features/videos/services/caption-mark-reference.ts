import type { MarkLayout } from "./caption-mark-attachment";

/**
 * Where the marks sit on the Quran caption face, verified by eye on the frame it came from.
 *
 * This is the reference the render path measures a probe frame against. It is the layout of
 * `scripts/tests/fixtures/caption-marks/amiri-attached.png`: the probe's own verse, drawn through
 * the composition's own style block at the Quran preset's size, with ffmpeg's subtitles filter
 * and `fontsdir=public/fonts`, in the face the Quran preset selects. On that frame every fatha,
 * damma, shadda and dot sits on the letter it belongs to. The companion fixture,
 * `naskh-detached.png`, is the same verse through the same path in Noto Naskh Arabic, and it is
 * the frame that shipped: the marks float in a row above the words. The test in
 * `scripts/tests/caption-mark-attachment.test.ts` holds this constant to that frame and holds the
 * check to failing on the other one.
 *
 * Coordinates are pixels in the 1080x1920 probe frame; `markLayout` normalises them by the letter
 * band's height before comparing, so the same reference survives a resize.
 */
export const QURAN_CAPTION_MARK_REFERENCE: MarkLayout = {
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
};

/**
 * The verified mark layout for a caption family, or null when nobody has verified that face.
 *
 * A family with no reference is not "probably fine": it is a face whose marks nobody has looked
 * at, and the Quran render path refuses to draw scripture in one. Adding a face means rendering
 * the probe verse in it, looking at the frame, and adding the layout here.
 */
export function captionMarkReferenceFor(family: string): MarkLayout | null {
  return family === "Amiri" ? QURAN_CAPTION_MARK_REFERENCE : null;
}
