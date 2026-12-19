/**
 * An error shell is the document Next renders when a page's render throws.
 *
 * It is not a 500. The response carries the status of whatever threw - 200 for a page that
 * rendered an error boundary - and the document opens with `<html id="__next_error__">`
 * instead of the app's own html element. Every status-code check we own therefore calls it
 * healthy, which is how four pages sat broken on production on 19 December 2026:
 *
 *   /en/stories  200, 26,419 bytes, payload carried NEXT_REDIRECT;replace;/stories;308;
 *   /en/lessons  200, 26,419 bytes, the same shape
 *   /en/youtube  200, 27,146 bytes, the same shape
 *   /duas        200, 28,627 bytes, the same shape
 *
 * All four were pages whose render threw a redirect. The marker is the evidence, and it is
 * evidence about the document rather than about the request, which is why it catches the case
 * a status cannot.
 */

export const ERROR_SHELL_MARKER = 'id="__next_error__"';

/**
 * The routes whose document is an error shell on purpose.
 *
 * The app's not-found page renders through the same boundary, so its document carries the
 * marker and its status is 404. That is honest: it says the page is not here, and the status
 * says it too. The rule this file serves is about a document that claims success while
 * showing a failure, so a 404 document is outside it.
 */
export const ERROR_SHELL_EXEMPT_ROUTES = new Map([
  ["/404", "the not-found document renders through the same boundary; its status is 404, not 200"],
  ["/_not-found", "Next's own name for the not-found document"],
  // The global error boundary is a page whose whole job is to be an error document: Next
  // prerenders it so it can be served when the app throws before React hydrates. Its document
  // is a shell by definition. Found the hard way - the first deploy carrying this guard refused
  // at step 27 on 19 December 2026 naming exactly this route, 1 of 7,080 documents read.
  ["/_global-error", "the global error boundary is an error document on purpose; it is what renders when the app throws"],
]);

/**
 * @param {{route: string, html: unknown, source?: string}[]} entries
 * @returns {{route: string, source: string}[]} the entries that are an error shell
 */
export function findErrorShells(entries) {
  const violations = [];
  for (const entry of entries ?? []) {
    if (!entry || typeof entry.route !== "string") continue;
    if (ERROR_SHELL_EXEMPT_ROUTES.has(entry.route)) continue;
    if (!isErrorShell(entry.html)) continue;
    violations.push({ route: entry.route, source: entry.source ?? "" });
  }
  return violations;
}

/**
 * The exempt documents that WOULD have been reported if the exemption did not exist.
 *
 * findErrorShells() skips an exempt route before it reads the document, which is what makes the
 * exemption cheap. It also means a run's "0 found" cannot tell a reader whether the guard looked
 * and found nothing, or was never asked about the one document that is a shell on purpose.
 * Counting the exempt shells is what keeps the line legible: "7080 read, 0 found, 1 exempt" says
 * the scan ran, detection fired, and the one hit was a document whose whole job is to be an error
 * document. The first deploy carrying the exemption printed "7080 read, 0 found" and nothing
 * else, which reads exactly like a guard that has stopped working.
 *
 * @param {{route: string, html: unknown, source?: string}[]} entries
 * @returns {{route: string, source: string}[]} the exempt entries whose document is an error shell
 */
export function findExemptErrorShells(entries) {
  const exempt = [];
  for (const entry of entries ?? []) {
    if (!entry || typeof entry.route !== "string") continue;
    if (!ERROR_SHELL_EXEMPT_ROUTES.has(entry.route)) continue;
    if (!isErrorShell(entry.html)) continue;
    exempt.push({ route: entry.route, source: entry.source ?? "" });
  }
  return exempt;
}

/** @param {unknown} html */
export function isErrorShell(html) {
  return typeof html === "string" && html.includes(ERROR_SHELL_MARKER);
}
