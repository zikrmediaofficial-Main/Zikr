/**
 * The text on every quran film is Tanzil's, and Tanzil's licence is a condition of publishing it.
 *
 * public/quran/NOTICE.md and public/quran/manifest.json both record the corpus we render: Tanzil Quran Text
 * (Uthmani), Version 1.1, https://tanzil.net, Creative Commons Attribution 3.0. That licence permits commercial
 * use and redistribution inside a work - a monetised video may carry the text - on two conditions: clear
 * attribution, and no modification of the text itself.
 *
 * The repo enforced neither. The recitation credit is checked in code (quran-credit.ts, describeMissingQuranCredit)
 * and names Quran Foundation and the reciter, which is the AUDIO obligation; the text obligation was recorded in
 * NOTICE.md, which no viewer of a video reads. A film rendering Tanzil text and crediting nobody breaches the
 * licence quietly: nobody complains until someone does, and by then the cost is proportional to how many videos
 * are out.
 *
 * So the text credit is a line in the caption, next to the recitation credit, and the same guard requires it.
 */
export const QURAN_TEXT_SOURCE = {
  name: "Tanzil Quran Text (Uthmani)",
  version: "1.1",
  url: "https://tanzil.net",
  licence: "CC BY 3.0",
  licenceUrl: "https://creativecommons.org/licenses/by/3.0/",
  /** Where the corpus and its notice live in this repository. */
  noticePath: "public/quran/NOTICE.md",
  manifestPath: "public/quran/manifest.json",
} as const;

/**
 * The attribution line, in Arabic like the rest of the caption.
 *
 * CC BY 3.0 asks for the title, the source and the licence; all three are in the line rather than spread across
 * the caption, so a viewer can see what the text is and on what terms without opening a link.
 */
export function quranTextCreditAr(): string {
  return (
    `النص: ${QURAN_TEXT_SOURCE.name} ${QURAN_TEXT_SOURCE.version} — ` +
    `${QURAN_TEXT_SOURCE.url} — ${QURAN_TEXT_SOURCE.licence}`
  );
}

/**
 * What the guard looks for. The name is enough and it is what a viewer reads; matching the licence string as well
 * would fail a caption that names Tanzil in another wording, which is still a compliant attribution.
 */
export const QURAN_TEXT_CREDIT_PATTERN = /tanzil|تنزيل/iu;
