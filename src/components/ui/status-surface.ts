/**
 * Status surfaces on the admin panel.
 *
 * The admin panel renders on a light surface, so a pale text token is invisible: the
 * data-read card shipped «تعمل» at 1.06:1 (pale mint #D7FAE9 on pale mint #F2FBF8) while
 * every style rule looked deliberate, and the card directly below it carried the same
 * token. One value, named here, is what both cards read.
 *
 * Measured on the deployed panel: text-brand-cream/60 on the status wash is 6.61:1 against
 * #F2FBF8. scripts/contrast-admin-baseline.json holds the numbers; scripts/contrast-admin-check.mjs
 * re-measures them from a signed-in screenshot.
 */
export const STATUS_SURFACE_TEXT = "text-brand-cream/60";

export const statusSurface = {
  success: `border-emerald-500/20 bg-emerald-500/5 ${STATUS_SURFACE_TEXT}`,
  warning: `border-amber-500/25 bg-amber-500/10 ${STATUS_SURFACE_TEXT}`,
  danger: `border-red-500/30 bg-red-500/10 ${STATUS_SURFACE_TEXT}`,
} as const;
