/**
 * العدد والمعدود في العربية: الدالّة الواحدة التي تُنتج «نتيجة واحدة»، «نتيجتان»، «4 نتائج»، «11 نتيجة»، «لا نتائج».
 *
 * Why this exists: 147 places in this repo printed a number next to a singular noun, so every one of
 * them was wrong for every count except one. Arabic does not have an "N + noun" form; it has four
 * shapes that depend on the number, and a fifth for zero:
 *
 *   n === 0        لا + plural          لا نتائج
 *   n === 1        singular + واحدة     نتيجة واحدة
 *   n === 2        the dual              نتيجتان
 *   3 .. 10        the plural            4 نتائج
 *   11 .. 99       the singular          11 نتيجة
 *   100 and up     the singular          100 نتيجة
 *
 * The caller supplies the forms, because only the caller knows the noun. `many` is the singular and
 * therefore also the place where the accusative belongs: a noun that takes the accusative after
 * 11-99 passes «عنصرًا» as `many` and gets «11 عنصرًا» while 3-10 still read «3 عناصر». That is why
 * there is no separate flag for the accusative: the form the caller supplies decides it.
 *
 * Two entry points, because some screens print the number themselves and need only the noun:
 *   countLabel(n, forms)  → "4 نتائج"   (number and noun)
 *   countNoun(n, forms)   → "نتائج"     (noun only)
 */

export type ArabicCountForms = {
  /** The noun for one, as a complete phrase: «نتيجة واحدة» or «صفحة واحدة». */
  one: string;
  /** The dual: «نتيجتان»، «صفحتان». */
  two: string;
  /** The plural used for 3 through 10, and for zero: «نتائج»، «صفحات». */
  few: string;
  /** The singular used for 11 and above, and the place to put the accusative: «نتيجة»، «عنصرًا». */
  many: string;
  /** Optional override for zero, when «لا نتائج» is not the sentence the screen wants. */
  none?: string;
};

function normalize(count: number): number {
  // A count that is not a finite number is not zero: the caller has no count to print, and pretending
  // otherwise is how a failed read becomes a zero on screen. Callers should check for that case first.
  if (!Number.isFinite(count)) {
    throw new Error(`countLabel needs a finite count, received ${String(count)}`);
  }
  return Math.abs(Math.trunc(count));
}

/** The noun alone, in the form the number requires. */
export function countNoun(count: number, forms: ArabicCountForms): string {
  const n = normalize(count);
  if (n === 0) return forms.few;
  if (n === 1) return forms.one;
  if (n === 2) return forms.two;
  if (n <= 10) return forms.few;
  return forms.many;
}

/** The number with its noun, in the form the number requires. */
export function countLabel(count: number, forms: ArabicCountForms, formatNumber?: (n: number) => string): string {
  const n = normalize(count);
  const print = formatNumber ?? ((value: number) => value.toLocaleString("ar-EG-u-nu-latn"));
  if (n === 0) return forms.none ?? `لا ${forms.few}`;
  if (n === 1) return forms.one;
  if (n === 2) return forms.two;
  return `${print(n)} ${countNoun(n, forms)}`;
}
