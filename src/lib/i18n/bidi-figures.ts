/**
 * A figure keeps its order inside a right-to-left paragraph.
 *
 * "40.3 MB / 10280.3 MB" reached an Arabic reader as "MB 10280.3 MB 40.3": two
 * left-to-right runs in a right-to-left sentence, reordered around each other by the bidi
 * algorithm, so the unit appeared twice in front and the numbers swapped. "1 – 604" became
 * "604 – 1" the same way. Neither is a formatting bug in the arithmetic; both are a missing
 * isolation, and the reader sees a wrong number either way.
 *
 * One module, so a page cannot invent its own formatting and quietly reintroduce the class.
 * Each helper wraps its figure in FSI/PDI (U+2068 / U+2069) and takes its unit or sign from
 * the caller's copy table rather than a hardcoded Latin one.
 */

type UnitCopy = { numberLocale: string; megabyte: string };
type SignCopy = { numberLocale: string; percentSign: string };

function isolate(text: string): string {
  return "\u2068" + text + "\u2069";
}

/** A storage figure: the number, its unit, one run. */
export function storageFigure(megabytes: number, copy: UnitCopy): string {
  const value = megabytes.toLocaleString(copy.numberLocale, { maximumFractionDigits: 1 });
  return isolate(value + " " + copy.megabyte);
}

/** A percentage, with the sign the reader's script uses. */
export function percentFigure(percent: number, copy: SignCopy): string {
  return isolate(percent.toLocaleString(copy.numberLocale) + copy.percentSign);
}

/** A range, low to high, as one run. */
export function rangeFigure(low: number, high: number, copy: { numberLocale: string }): string {
  return isolate(low.toLocaleString(copy.numberLocale) + " – " + high.toLocaleString(copy.numberLocale));
}
