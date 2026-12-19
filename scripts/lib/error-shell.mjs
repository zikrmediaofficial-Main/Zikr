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

/** @param {unknown} html */
export function isErrorShell(html) {
  return typeof html === "string" && html.includes(ERROR_SHELL_MARKER);
}
