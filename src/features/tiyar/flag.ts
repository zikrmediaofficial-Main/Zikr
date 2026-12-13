/**
 * The تيار surface ships dark. The flag is read at build time, so it is a deploy switch:
 * set NEXT_PUBLIC_TIYAR_FEED=1 in the environment and the route exists; leave it unset and
 * both locales return 404. Nothing in the navigation points at either route, and the pages
 * carry robots noindex, so no visitor can reach it until it is turned on deliberately.
 */
export const TIYAR_FEED_FLAG = "NEXT_PUBLIC_TIYAR_FEED";

export function isTiyarFeedEnabled(): boolean {
  return process.env[TIYAR_FEED_FLAG] === "1";
}
