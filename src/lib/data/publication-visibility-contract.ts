export type PublicContentTable = "articles" | "duas" | "prophets" | "companions";
export type DatabasePublicationState =
  | "published"
  | "unpublished"
  | "missing"
  | "unknown"
  /**
   * The lookup itself failed: the database did not answer, so nothing is known about this slug
   * either way. Kept apart from "unknown" on purpose - see shouldSuppressOfflineFallback.
   */
  | "unreachable";

/**
 * If the database says a slug is unpublished, or it answers without that slug, do not resurrect a
 * stale offline snapshot. Published and missing rows may still use the static fallback.
 *
 * "unreachable" is NOT suppression. The rule above exists so an offline snapshot cannot outlive a
 * decision the database actually made; when the database does not answer there is no decision to
 * respect, and treating the silence as one turned a failed read into a dark section. Measured on
 * 2026-12-20 with SUPABASE_URL at 127.0.0.1:9: every companion slug came back "unknown", every
 * candidate was filtered out, and /companions answered {"companions":[],"unavailable":true} while
 * videos, prophets, battles and hadith all served their bundled content from the same dead database.
 */
export function shouldSuppressOfflineFallback(state: DatabasePublicationState): boolean {
  return state === "unpublished" || state === "unknown";
}
