/**
 * Game numbers, formatted in the language of the page that shows them.
 *
 * This lives outside the game kit because the kit imports a stylesheet, and a module that pulls
 * in CSS cannot be imported by a test. The formatter is the piece a test needs to reach.
 */

export function safeGameNumber(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.floor(value)));
}

/**
 * Format a game number in the language of the page that renders it.
 *
 * `locale` has no default on purpose: the formatter used to decide the language itself, so a
 * call site that forgot to ask rendered Arabic-Indic digits on an English page, and Arabic-Indic
 * zero is a raised dot, which reads as a missing value rather than as a wrong numeral. With no
 * default, a call site that does not say which language it is does not compile.
 *
 * That guard covers call sites that pass a number. It cannot cover one that builds a string
 * first, which is why scripts/tests/game-digits-locale.test.ts also asserts that no HUD counter
 * concatenates numbers before the formatter sees them.
 */
export function formatGameNumber(value: number, locale: "ar" | "en") {
  return new Intl.NumberFormat(locale === "en" ? "en-US" : "ar-EG", { maximumFractionDigits: 0 }).format(
    safeGameNumber(value)
  );
}
