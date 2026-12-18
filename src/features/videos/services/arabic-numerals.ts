/**
 * Arabic-Indic digits for anything that reaches a viewer as Arabic text.
 *
 * The channel reads Arabic-Indic everywhere except one place: the on-screen credit line was
 * formatted with the raw ayah number, so two videos published a minute apart carried «الآية ١٥»
 * and «الآية 17». One formatter, used by every Arabic string that names a verse, is the fix: a
 * number that is formatted where it is written will drift again, a number that is formatted by one
 * function cannot.
 *
 * Latin digits are kept where the number is a machine reference rather than prose - a source URL,
 * a source id, the colon form in a YouTube title - because those are read by search and by people
 * looking for "30:17", not by a reader following an Arabic sentence.
 */
const ARABIC_INDIC = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];

/** Convert every ASCII digit in the value to its Arabic-Indic counterpart. */
export function toArabicIndic(value: number | string): string {
  return String(value).replace(/[0-9]/g, (digit) => ARABIC_INDIC[Number(digit)]);
}
