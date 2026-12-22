/**
 * Is a failed contrast net the site, or the data layer underneath it?
 *
 * On 2026-12-22 the deploy of 9fad6c9d rolled itself back at 18:41 for a reason that had nothing to
 * do with what it shipped: the public contrast sweep judged 6 of 8 pages and failed on the two it
 * could not read, the gate exited 1 on that verdict, and the rollback step - which is correct to
 * fire on a failed post-deploy check - took both Workers back. The Supabase project was answering
 * 402 to every request, so pages were rendering their unavailable state and the sweep could not
 * measure them. A deploy was punished for an outage it did not cause, and a build that was serving
 * fine was taken off production.
 *
 * The distinction this file draws, and nothing wider:
 *   - a page that was READ and is worse than production is a regression, whatever the data layer
 *     is doing, and still fails the deploy;
 *   - a page that could not be read at all, while the data layer answers 402, is a measurement that
 *     could not run. It is reported as an annotation naming the status and the endpoint, and the
 *     contrast is skipped rather than failing the deploy.
 *
 * The annotation is not a pass: it says in words that the surface was not measured, so nobody reads
 * a green run as a contrast-clean one.
 */

/** The status the restricted Supabase project answers, and the only one this rule treats as an outage. */
export const RESTRICTED_STATUS = 402;

/**
 * Ask the data layer whether it is refusing requests.
 *
 * One read, no retries, and every failure mode other than 402 is "not restricted": a probe that
 * cannot answer must not become a licence to skip a contrast failure.
 *
 * @param {object} options
 * @param {string} [options.url] Supabase base URL
 * @param {string} [options.key] anon key
 * @param {(url: string, init: object) => Promise<{status: number, text: () => Promise<string>}>} [options.fetchImpl]
 * @param {string} [options.table] the table probed; any public table answers the same way
 * @returns {Promise<{restricted: boolean, status: number, endpoint: string, detail: string}>}
 */
export async function probeRestriction({ url, key, fetchImpl = globalThis.fetch, table = "site_settings" } = {}) {
  if (!url) return { restricted: false, status: 0, endpoint: "", detail: "no Supabase URL in this run, so the data layer was not probed" };
  const endpoint = `${String(url).replace(/\/$/, "")}/rest/v1/${table}?select=key&limit=1`;
  try {
    const res = await fetchImpl(endpoint, { headers: key ? { apikey: key, Authorization: `Bearer ${key}` } : {} });
    const body = typeof res.text === "function" ? (await res.text()).slice(0, 300) : "";
    return {
      restricted: res.status === RESTRICTED_STATUS,
      status: res.status,
      endpoint,
      detail: body.replace(/\s+/g, " ").slice(0, 200),
    };
  } catch (error) {
    return { restricted: false, status: 0, endpoint, detail: `the probe did not answer: ${String(error).slice(0, 120)}` };
  }
}

/**
 * What the deploy should do with a contrast verdict, given what the data layer said.
 *
 * @param {object} options
 * @param {{kind?: string, verdict?: {fail?: boolean, reasons?: string[]}, pages?: unknown[]}} options.report the sweep artifact
 * @param {number} [options.failures] measured element failures
 * @param {Awaited<ReturnType<typeof probeRestriction>>} options.restriction
 * @returns {{action: "skip"|"fail"|"pass", reason: string}}
 */
export function decideContrastOutcome({ report, failures = 0, restriction }) {
  const kind = report?.verdict?.kind ?? "unmeasured";
  const measured = Number(failures) || 0;

  if (kind !== "fail" && kind !== "unmeasured") {
    return { action: "pass", reason: `the sweep's own verdict was ${kind}` };
  }

  // A page that was read and is worse than production is a regression. The data layer being
  // restricted does not excuse it, and this is the branch that must never be softened.
  if (measured > 0) {
    return { action: "fail", reason: `the sweep measured ${measured} failing element(s), which is a regression whatever the data layer is doing` };
  }

  if (restriction?.restricted) {
    return {
      action: "skip",
      reason:
        `the contrast could not be measured because the data layer is restricted: ${restriction.endpoint} answered ${restriction.status}` +
        ` (${restriction.detail}). Nothing here says a page is worse than production, and nothing is rolled back on it`,
    };
  }

  return {
    action: "fail",
    reason:
      `the sweep's verdict was ${kind} with no measured failure, and the data layer did not answer ${RESTRICTED_STATUS}` +
      ` (${restriction?.endpoint || "no probe"}: ${restriction?.status || "no answer"}), so this is a measurement that failed for another reason`,
  };
}
